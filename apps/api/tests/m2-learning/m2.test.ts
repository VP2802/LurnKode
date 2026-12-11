import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../../src/index';
import { db, users, courses, notifications } from '../../src/db';
import { createTokenServiceFromEnvironment, type TokenService } from '../../src/services/token.service';
import { UserRole } from '../../src/types';
import { env } from '../../src/config/env';

describe('M1 + M2 Full Integration — Curriculum, Sequential Learning, Interactions & RAG', () => {
  let tokenService: TokenService;

  const adminId = randomUUID();
  const instructor1Id = randomUUID();
  const instructor2Id = randomUUID();
  const learnerId = randomUUID();

  let adminHeaders: Record<string, string>;
  let inst1Headers: Record<string, string>;
  let inst2Headers: Record<string, string>;
  let learnerHeaders: Record<string, string>;

  let courseId: string;
  let chapterId: string;
  let lesson1Id: string;
  let lesson2Id: string;
  let material1Id: string;
  let rootDiscussionId: string;

  afterAll(async () => {
    await db.delete(notifications).where(eq(notifications.userId, learnerId));
    await db.delete(courses).where(inArray(courses.instructorId, [instructor1Id, instructor2Id]));
    await db.delete(users).where(inArray(users.id, [adminId, instructor1Id, instructor2Id, learnerId]));
  });
  beforeAll(async () => {
    tokenService = await createTokenServiceFromEnvironment();
    const passwordHash = await Bun.password.hash('Password123!', { algorithm: 'argon2id' });

    // 1. Tạo tài khoản thật trong bảng users của M1
    await db.insert(users).values([
      {
        id: adminId,
        email: `admin.${adminId}@lurnkode.test`,
        passwordHash,
        fullName: 'System Admin',
        role: 'Admin',
        status: 'active',
      },
      {
        id: instructor1Id,
        email: `inst1.${instructor1Id}@lurnkode.test`,
        passwordHash,
        fullName: 'Instructor One',
        role: 'Instructor',
        status: 'active',
      },
      {
        id: instructor2Id,
        email: `inst2.${instructor2Id}@lurnkode.test`,
        passwordHash,
        fullName: 'Instructor Two',
        role: 'Instructor',
        status: 'active',
      },
      {
        id: learnerId,
        email: `learner.${learnerId}@lurnkode.test`,
        passwordHash,
        fullName: 'Learner Student',
        role: 'Learner',
        status: 'active',
      },
    ]);

    // 2. Cấp phát JWT RS256 thật từ M1 TokenService
    const [adminToken, inst1Token, inst2Token, learnerToken] = await Promise.all([
      tokenService.issueAccessToken({ id: adminId, role: UserRole.Admin }),
      tokenService.issueAccessToken({ id: instructor1Id, role: UserRole.Instructor }),
      tokenService.issueAccessToken({ id: instructor2Id, role: UserRole.Instructor }),
      tokenService.issueAccessToken({ id: learnerId, role: UserRole.Learner }),
    ]);

    adminHeaders = { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` };
    inst1Headers = { 'content-type': 'application/json', authorization: `Bearer ${inst1Token}` };
    inst2Headers = { 'content-type': 'application/json', authorization: `Bearer ${inst2Token}` };
    learnerHeaders = { 'content-type': 'application/json', authorization: `Bearer ${learnerToken}` };
  });

  it('Instructor course list includes owned drafts and excludes other owners', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));

    const ownCourse = ((await (await send('POST', '/api/v1/courses', inst1Headers, { title: 'INTERIM-TEST owned draft' })).json()) as any).data;
    const otherCourse = ((await (await send('POST', '/api/v1/courses', inst2Headers, { title: 'INTERIM-TEST other draft' })).json()) as any).data;
    const list = await send('GET', '/api/v1/my/courses', inst1Headers);
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as any;
    expect(listBody.data.some((course: { id: string; status: string }) => course.id === ownCourse.id && course.status === 'draft')).toBe(true);
    expect(listBody.data.some((course: { id: string }) => course.id === otherCourse.id)).toBe(false);
    expect((await send('GET', '/api/v1/my/courses', learnerHeaders)).status).toBe(403);
    expect((await send('GET', `/api/v1/courses/${ownCourse.id}`, learnerHeaders)).status).toBe(404);
    expect((await send('GET', `/api/v1/courses/${ownCourse.id}`, inst1Headers)).status).toBe(200);
  });

  it('Leave course: learner can leave, then re-enroll', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));

    const course = ((await (await send('POST', '/api/v1/courses', inst1Headers, { title: 'Leave test' })).json()) as any).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });

    expect((await send('POST', `/api/v1/courses/${course.id}/enroll`, learnerHeaders)).status).toBe(201);
    expect((await send('DELETE', `/api/v1/courses/${course.id}/enroll`, learnerHeaders)).status).toBe(204);
    const again = await send('DELETE', `/api/v1/courses/${course.id}/enroll`, learnerHeaders);
    expect(again.status).toBe(403);
    expect(((await again.json()) as any).error.code).toBe('NOT_ENROLLED');
    expect((await send('POST', `/api/v1/courses/${course.id}/enroll`, learnerHeaders)).status).toBe(201);
    expect((await send('DELETE', `/api/v1/courses/${course.id}/enroll`, inst1Headers)).status).toBe(403);
  });

  it('Edge: delete last updated lesson of learner', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));

    const course = ((await (await send('POST', '/api/v1/courses', inst1Headers, { title: 'Edge delete' })).json()) as any).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const ch = ((await (await send('POST', `/api/v1/courses/${course.id}/chapters`, inst1Headers, { title: 'C' })).json()) as any).data;
    const l1 = ((await (await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'L1' })).json()) as any).data;
    await send('POST', `/api/v1/courses/${course.id}/enroll`, learnerHeaders);
    await send('POST', `/api/v1/lessons/${l1.id}/complete`, learnerHeaders);

    const del = await send('DELETE', `/api/v1/lessons/${l1.id}`, inst1Headers);
    expect(del.status).toBe(409);
    expect(((await del.json()) as any).error.code).toBe('LESSON_HAS_LEARNER_PROGRESS');
  });

  it('Stage 2 & Constraint 1, 6, 7, 8: Should manage curriculum hierarchy and enforce ownership & material rules', async () => {
    // 0. Kiểm tra status endpoint của M2
    const statusRes = await app.handle(new Request('http://localhost/api/v1/m2/status'));
    expect(statusRes.status).toBe(200);

    // 1. Instructor 1 tạo khóa học (201)
    const createCourseRes = await app.handle(
      new Request('http://localhost/api/v1/courses', {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Cloud Programming CO3103', description: 'M1+M2 Integration' }),
      })
    );
    expect(createCourseRes.status).toBe(201);
    courseId = ((await createCourseRes.json()) as any).data.id;

    // 2. Constraint 1: Instructor 2 cố tình sửa khóa học của Instructor 1 -> 403 NOT_COURSE_OWNER
    const hijackRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}`, {
        method: 'PATCH',
        headers: inst2Headers,
        body: JSON.stringify({ title: 'Hijacked Course' }),
      })
    );
    expect(hijackRes.status).toBe(403);
    expect(((await hijackRes.json()) as any).error.code).toBe('NOT_COURSE_OWNER');

    // 3. Instructor 1 publish khóa học (200) và kiểm tra danh sách + chi tiết khóa học
    const pubRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}`, {
        method: 'PATCH',
        headers: inst1Headers,
        body: JSON.stringify({ status: 'published' }),
      })
    );
    expect(pubRes.status).toBe(200);

    const listRes = await app.handle(
      new Request('http://localhost/api/v1/courses?page=1&limit=10&search=CO3103')
    );
    expect(listRes.status).toBe(200);

    const detailRes = await app.handle(new Request(`http://localhost/api/v1/courses/${courseId}`));
    expect(detailRes.status).toBe(200);

    // 4. Tạo Chapter 1 (auto orderIndex = 1) và cập nhật tên Chapter
    const chRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}/chapters`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Chapter 1: Architecture' }),
      })
    );
    expect(chRes.status).toBe(201);
    const chData = ((await chRes.json()) as any).data;
    expect(chData.orderIndex).toBe(1);
    chapterId = chData.id;

    const patchChRes = await app.handle(
      new Request(`http://localhost/api/v1/chapters/${chapterId}`, {
        method: 'PATCH',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Chapter 1: Updated Architecture' }),
      })
    );
    expect(patchChRes.status).toBe(200);

    // 5. Constraint 6: Tạo Chapter trùng orderIndex = 1 -> 409 DUPLICATE_ORDER_INDEX
    const dupChRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}/chapters`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Duplicate Chapter', orderIndex: 1 }),
      })
    );
    expect(dupChRes.status).toBe(409);
    expect(((await dupChRes.json()) as any).error.code).toBe('DUPLICATE_ORDER_INDEX');

    // 6. Tạo Lesson 1 & Lesson 2, cập nhật Lesson 1
    const l1Res = await app.handle(
      new Request(`http://localhost/api/v1/chapters/${chapterId}/lessons`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Lesson 1: REST & JWT' }),
      })
    );
    expect(l1Res.status).toBe(201);
    lesson1Id = ((await l1Res.json()) as any).data.id;

    const patchL1Res = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}`, {
        method: 'PATCH',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Lesson 1: REST, JWKS & JWT' }),
      })
    );
    expect(patchL1Res.status).toBe(200);

    const l2Res = await app.handle(
      new Request(`http://localhost/api/v1/chapters/${chapterId}/lessons`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Lesson 2: Drizzle & pgvector' }),
      })
    );
    expect(l2Res.status).toBe(201);
    lesson2Id = ((await l2Res.json()) as any).data.id;

    // 7. Constraint 7 & 8: Gắn cờ RAG cho video material -> 400 INVALID_RAG_SOURCE_TYPE
    const badRagRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/materials`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({
          type: 'video',
          title: 'Intro Video',
          contentUrl: 'https://example.com/v.mp4',
          isRagSource: true,
        }),
      })
    );
    expect(badRagRes.status).toBe(400);
    expect(((await badRagRes.json()) as any).error.code).toBe('INVALID_RAG_SOURCE_TYPE');

    // 8. Tạo Markdown Material hợp lệ có isRagSource = true (201) và cập nhật Material
    const validMatRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/materials`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({
          type: 'markdown',
          title: 'JWT RS256 Notes',
          textContent: '# RS256 uses asymmetric key pairs',
          isRagSource: true,
        }),
      })
    );
    expect(validMatRes.status).toBe(201);
    material1Id = ((await validMatRes.json()) as any).data.id;

    const studentDetail = await app.handle(new Request(`http://localhost/api/v1/courses/${courseId}`, { headers: learnerHeaders }));
    const studentDetailBody = (await studentDetail.json()) as any;
    const studentLesson = studentDetailBody.data.chapters.flatMap((chapter: any) => chapter.lessons).find((lesson: any) => lesson.id === lesson1Id);
    expect(studentLesson.materials).toBeUndefined();

    const ownerDetail = await app.handle(new Request(`http://localhost/api/v1/courses/${courseId}`, { headers: inst1Headers }));
    const ownerDetailBody = (await ownerDetail.json()) as any;
    const ownerLesson = ownerDetailBody.data.chapters.flatMap((chapter: any) => chapter.lessons).find((lesson: any) => lesson.id === lesson1Id);
    expect(ownerLesson.materials.some((material: any) => material.id === material1Id)).toBe(true);

    const patchMatRes = await app.handle(
      new Request(`http://localhost/api/v1/materials/${material1Id}`, {
        method: 'PATCH',
        headers: inst1Headers,
        body: JSON.stringify({ title: 'Updated JWT RS256 Notes' }),
      })
    );
    expect(patchMatRes.status).toBe(200);
  });

  it('Stage 3 & Constraint 2, 4, 5: Should enforce enrollment rules, sequential access, and monotonic progress', async () => {
    // 1. Constraint 2: Instructor không được enroll (403)
    const selfEnrollRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}/enroll`, {
        method: 'POST',
        headers: inst1Headers,
      })
    );
    expect(selfEnrollRes.status).toBe(403);

    // 2. Learner enroll khóa học (201) và xem danh sách khóa đã đăng ký (200)
    const enrollRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}/enroll`, {
        method: 'POST',
        headers: learnerHeaders,
      })
    );
    expect(enrollRes.status).toBe(201);

    const myEnrollRes = await app.handle(
      new Request('http://localhost/api/v1/my/enrollments', { headers: learnerHeaders })
    );
    expect(myEnrollRes.status).toBe(200);

    // 3. Enroll trùng lần 2 -> 409 ALREADY_ENROLLED
    const dupEnrollRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}/enroll`, {
        method: 'POST',
        headers: learnerHeaders,
      })
    );
    expect(dupEnrollRes.status).toBe(409);

    // 4. Constraint 4: Learner nhảy cóc vào Lesson 2 khi chưa học Lesson 1 -> 403 SEQUENTIAL_PREREQUISITE_FAILED
    const skipRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson2Id}/access`, {
        headers: learnerHeaders,
      })
    );
    expect(skipRes.status).toBe(403);
    expect(((await skipRes.json()) as any).error.code).toBe('SEQUENTIAL_PREREQUISITE_FAILED');

    // 5. Admin & Owner Instructor được phép truy cập thẳng Lesson 2 (200)
    const adminAccRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson2Id}/access`, { headers: adminHeaders })
    );
    expect(adminAccRes.status).toBe(200);

    // 6. Learner học Lesson 1 (200) -> Complete Lesson 1 (200) -> Mở khóa Lesson 2 (200)
    const l1AccRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/access`, { headers: learnerHeaders })
    );
    expect(l1AccRes.status).toBe(200);

    const comp1Res = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/complete`, {
        method: 'POST',
        headers: learnerHeaders,
      })
    );
    expect(comp1Res.status).toBe(200);

    const l2AccRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson2Id}/access`, { headers: learnerHeaders })
    );
    expect(l2AccRes.status).toBe(200);

    // 7. Constraint 5: Complete Lesson 2 rồi gọi lại Complete Lesson 1 -> lastAccessedLessonId vẫn giữ ở Lesson 2
    await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson2Id}/complete`, {
        method: 'POST',
        headers: learnerHeaders,
      })
    );
    const reCompleteL1 = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/complete`, {
        method: 'POST',
        headers: learnerHeaders,
      })
    );
    expect(((await reCompleteL1.json()) as any).data.lastAccessedLessonId).toBe(lesson2Id);
  });

  it('Stage 4 & Constraint 3, 9, 10: Should manage discussions, notifications, and internal RAG export', async () => {
    // 1. Constraint 10: Bình luận chỉ chứa khoảng trắng -> 400 EMPTY_TEXT_CONTENT
    const emptyDiscRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/discussions`, {
        method: 'POST',
        headers: learnerHeaders,
        body: JSON.stringify({ textContent: '    ' }),
      })
    );
    expect(emptyDiscRes.status).toBe(400);
    expect(((await emptyDiscRes.json()) as any).error.code).toBe('EMPTY_TEXT_CONTENT');

    // 2. Learner tạo câu hỏi gốc ở Lesson 1 (201)
    const rootRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/discussions`, {
        method: 'POST',
        headers: learnerHeaders,
        body: JSON.stringify({ textContent: 'How does JWKS work between M1 and M2?' }),
      })
    );
    expect(rootRes.status).toBe(201);
    rootDiscussionId = ((await rootRes.json()) as any).data.id;

    // 3. Constraint 9: Reply vào câu hỏi của Lesson 1 nhưng gọi từ endpoint của Lesson 2 -> 400 CROSS_LESSON_REPLY_FORBIDDEN
    const crossReplyRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson2Id}/discussions`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({ textContent: 'Cross lesson reply', parentId: rootDiscussionId }),
      })
    );
    expect(crossReplyRes.status).toBe(400);
    expect(((await crossReplyRes.json()) as any).error.code).toBe('CROSS_LESSON_REPLY_FORBIDDEN');

    // 4. Instructor 1 reply hợp lệ ở Lesson 1 (201) -> Sinh Notification cho Learner
    const validReplyRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/discussions`, {
        method: 'POST',
        headers: inst1Headers,
        body: JSON.stringify({
          textContent: 'M2 verifies RS256 tokens using M1 public key!',
          parentId: rootDiscussionId,
        }),
      })
    );
    expect(validReplyRes.status).toBe(201);

    // Xem danh sách bình luận cha-con của Lesson 1 (200)
    const listDiscRes = await app.handle(
      new Request(`http://localhost/api/v1/lessons/${lesson1Id}/discussions`, {
        headers: learnerHeaders,
      })
    );
    expect(listDiscRes.status).toBe(200);

    // 5. Constraint 3: Instructor 1 cố tình sửa câu hỏi của Learner -> 403 NOT_AUTHOR; Learner tự sửa -> 200
    const nonAuthorEditRes = await app.handle(
      new Request(`http://localhost/api/v1/discussions/${rootDiscussionId}`, {
        method: 'PATCH',
        headers: inst1Headers,
        body: JSON.stringify({ textContent: 'Edited by non-author' }),
      })
    );
    expect(nonAuthorEditRes.status).toBe(403);

    const authorEditRes = await app.handle(
      new Request(`http://localhost/api/v1/discussions/${rootDiscussionId}`, {
        method: 'PATCH',
        headers: learnerHeaders,
        body: JSON.stringify({ textContent: 'Updated question by Learner' }),
      })
    );
    expect(authorEditRes.status).toBe(200);

    // 6. Kiểm tra Notification của Learner và đánh dấu đã đọc (200)
    const notifListRes = await app.handle(
      new Request('http://localhost/api/v1/notifications', { headers: learnerHeaders })
    );
    expect(notifListRes.status).toBe(200);
    const notifs = ((await notifListRes.json()) as any).data;
    expect(notifs.length).toBeGreaterThanOrEqual(1);

    const markReadRes = await app.handle(
      new Request(`http://localhost/api/v1/notifications/${notifs[0].id}/read`, {
        method: 'PATCH',
        headers: learnerHeaders,
      })
    );
    expect(markReadRes.status).toBe(200);
    expect(((await markReadRes.json()) as any).data.isRead).toBe(true);

    // 7. Kiểm tra cổng tích hợp nội bộ /internal/rag-materials cho M4 AI Tutor
    const unauthInternal = await app.handle(new Request('http://localhost/internal/rag-materials'));
    expect(unauthInternal.status).toBe(401);

    if (env.INTERNAL_SERVICE_KEY) {
      const validInternal = await app.handle(
        new Request('http://localhost/internal/rag-materials', {
          headers: { 'x-internal-service-key': env.INTERNAL_SERVICE_KEY },
        })
      );
      expect(validInternal.status).toBe(200);
      const ragItems = ((await validInternal.json()) as any).data;
      expect(ragItems.some((item: any) => item.courseId === courseId)).toBe(true);
    }

    // 8. Kiểm tra xóa Discussion (204) và xóa Course (204)
    const delDiscRes = await app.handle(
      new Request(`http://localhost/api/v1/discussions/${rootDiscussionId}`, {
        method: 'DELETE',
        headers: learnerHeaders,
      })
    );
    expect(delDiscRes.status).toBe(204);

    const delCourseRes = await app.handle(
      new Request(`http://localhost/api/v1/courses/${courseId}`, {
        method: 'DELETE',
        headers: inst1Headers,
      })
    );
    expect(delCourseRes.status).toBe(204);
  });
  //New test for catgories
  it('Public course endpoints do not expose the instructor email', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;

    const course = (await json(await send('POST', '/api/v1/courses', inst1Headers, { title: 'Privacy check' }))).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });

    const detail = await json(await app.handle(new Request(`http://localhost/api/v1/courses/${course.id}`)));
    expect(detail.data.instructorName).toBeDefined();
    expect(detail.data.instructorEmail).toBeUndefined();

    const list = await json(await app.handle(new Request('http://localhost/api/v1/courses?search=Privacy%20check')));
    const item = list.data.find((c: any) => c.id === course.id);
    expect(item).toBeDefined();
    expect(item.instructorEmail).toBeUndefined();
  });
  it('my/enrollments reports progress and completion status', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;

    const course = (await json(await send('POST', '/api/v1/courses', inst1Headers, { title: 'Progress check' }))).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const ch = (await json(await send('POST', `/api/v1/courses/${course.id}/chapters`, inst1Headers, { title: 'C' }))).data;
    const l1 = (await json(await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'L1' }))).data;
    const l2 = (await json(await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'L2' }))).data;
    await send('POST', `/api/v1/courses/${course.id}/enroll`, learnerHeaders);

    const mine = async () =>
      (await json(await send('GET', '/api/v1/my/enrollments', learnerHeaders))).data.find((e: any) => e.courseId === course.id);

    let e = await mine();
    expect(e.totalLessons).toBe(2);
    expect(e.progress).toBe(0);
    expect(e.status).toBe('in_progress');

    await send('POST', `/api/v1/lessons/${l1.id}/complete`, learnerHeaders);
    e = await mine();
    expect(e.completedLessons).toBe(1);
    expect(e.progress).toBe(50);

    await send('POST', `/api/v1/lessons/${l2.id}/complete`, learnerHeaders);
    e = await mine();
    expect(e.progress).toBe(100);
    expect(e.status).toBe('completed');

    // Revisiting an earlier lesson must not lower progress
    await send('POST', `/api/v1/lessons/${l1.id}/complete`, learnerHeaders);
    e = await mine();
    expect(e.progress).toBe(100);
  });

  it('Categories: admin manages them and the catalog can filter by category', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;
    const name = `Cat-${randomUUID().slice(0, 8)}`;

    // Only an administrator can create categories
    expect((await send('POST', '/api/v1/categories', inst1Headers, { name })).status).toBe(403);
    const created = await send('POST', '/api/v1/categories', adminHeaders, { name });
    expect(created.status).toBe(201);
    const category = (await json(created)).data;

    // Duplicate names are refused
    const dup = await send('POST', '/api/v1/categories', adminHeaders, { name });
    expect(dup.status).toBe(409);
    expect((await json(dup)).error.code).toBe('CATEGORY_NAME_EXISTS');

    // A blank name is refused
    const blank = await send('POST', '/api/v1/categories', adminHeaders, { name: '   ' });
    expect(blank.status).toBe(400);
    expect((await json(blank)).error.code).toBe('EMPTY_CATEGORY_NAME');

    // A course can be created in the category; an unknown category is refused
    const course = (await json(await send('POST', '/api/v1/courses', inst1Headers,
      { title: 'In category', categoryId: category.id }))).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const bad = await send('POST', '/api/v1/courses', inst1Headers, { title: 'Bad category', categoryId: randomUUID() });
    expect(bad.status).toBe(404);

    // The public catalog filters by category and reports the category name
    const list = await json(await app.handle(new Request(`http://localhost/api/v1/courses?categoryId=${category.id}`)));
    expect(list.data.map((c: any) => c.id)).toEqual([course.id]);
    expect(list.data[0].categoryName).toBe(name);

    // The category can be removed from a course
    const cleared = await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { categoryId: null });
    expect(cleared.status).toBe(200);
    expect((await json(cleared)).data.categoryId).toBeNull();

    // Deleting a category keeps its courses and clears their category
    const course2 = (await json(await send('POST', '/api/v1/courses', inst1Headers,
      { title: 'Category deleted', categoryId: category.id }))).data;
    expect((await send('DELETE', `/api/v1/categories/${category.id}`, adminHeaders)).status).toBe(204);
    const detail2 = await json(await send('GET', `/api/v1/courses/${course2.id}`, inst1Headers));
    expect(detail2.data.categoryId).toBeNull();
  });
  it('my/enrollments returns nextLessonId for continue-learning flow', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;

    const course = (await json(await send('POST', '/api/v1/courses', inst1Headers, { title: 'Continue check' }))).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const ch = (await json(await send('POST', `/api/v1/courses/${course.id}/chapters`, inst1Headers, { title: 'C1' }))).data;
    const l1 = (await json(await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'L1' }))).data;
    const l2 = (await json(await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'L2' }))).data;
    await send('POST', `/api/v1/courses/${course.id}/enroll`, learnerHeaders);

    const mine = async () =>
      (await json(await send('GET', '/api/v1/my/enrollments', learnerHeaders))).data.find((e: any) => e.courseId === course.id);

    // Chưa học bài nào -> trỏ bài 1
    expect((await mine()).nextLessonId).toBe(l1.id);

    // Xong bài 1 -> trỏ bài 2
    await send('POST', `/api/v1/lessons/${l1.id}/complete`, learnerHeaders);
    expect((await mine()).nextLessonId).toBe(l2.id);

    // Xong bài cuối -> giữ ở bài cuối
    await send('POST', `/api/v1/lessons/${l2.id}/complete`, learnerHeaders);
    expect((await mine()).nextLessonId).toBe(l2.id);
  });

  it('Enrolled learners receive a notification when a new lesson is added to a published course', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;

    const course = (await json(await send('POST', '/api/v1/courses', inst1Headers, { title: 'Notify check' }))).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const ch = (await json(await send('POST', `/api/v1/courses/${course.id}/chapters`, inst1Headers, { title: 'C1' }))).data;
    const enroll = (await json(await send('POST', `/api/v1/courses/${course.id}/enroll`, learnerHeaders))).data;

    await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'Brand New Lesson' });

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, enroll.learnerId));
    expect(rows.some((n) => n.textMsg.includes('Brand New Lesson'))).toBe(true);
  });

  it('Admin learning stats endpoint enforces Admin role and returns aggregated counts', async () => {
    const send = (method: string, path: string, headers: Record<string, string>) =>
      app.handle(new Request(`http://localhost${path}`, { method, headers }));
    const json = async (res: Response) => (await res.json()) as any;

    expect((await send('GET', '/api/v1/admin/stats/learning', learnerHeaders)).status).toBe(403);
    expect((await send('GET', '/api/v1/admin/stats/learning', inst1Headers)).status).toBe(403);

    const res = await send('GET', '/api/v1/admin/stats/learning', adminHeaders);
    expect(res.status).toBe(200);
    const data = (await json(res)).data;
    expect(typeof data.totalCourses).toBe('number');
    expect(typeof data.totalEnrollments).toBe('number');
    expect(typeof data.completionRate).toBe('number');
    expect(Array.isArray(data.courses)).toBe(true);
  });
  it('Courses support prerequisites on creation, detail fetch, update, and clearing', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;

    // Tạo khóa học kèm prerequisites
    const createdRes = await send('POST', '/api/v1/courses', inst1Headers, {
      title: 'Advanced Algorithms',
      prerequisites: 'Basic data structures and C++',
    });
    expect(createdRes.status).toBe(201);
    const course = (await json(createdRes)).data;
    expect(course.prerequisites).toBe('Basic data structures and C++');

    // Xuất bản và kiểm tra API công khai trả về đúng prerequisites
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const detail = await json(await app.handle(new Request(`http://localhost/api/v1/courses/${course.id}`)));
    expect(detail.data.prerequisites).toBe('Basic data structures and C++');

    // Cập nhật prerequisites mới
    const updatedRes = await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, {
      prerequisites: 'Discrete Mathematics and Big-O notation',
    });
    expect(updatedRes.status).toBe(200);
    expect((await json(updatedRes)).data.prerequisites).toBe('Discrete Mathematics and Big-O notation');

    // Xóa prerequisites (set về null)
    const clearedRes = await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, {
      prerequisites: null,
    });
    expect(clearedRes.status).toBe(200);
    expect((await json(clearedRes)).data.prerequisites).toBeNull();
  });

  it('Content reports: users can report valid targets and admins can list and resolve reports', async () => {
    const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
      app.handle(new Request(`http://localhost${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      }));
    const json = async (res: Response) => (await res.json()) as any;

    // Chuẩn bị dữ liệu khóa học & bài học để báo cáo
    const course = (await json(await send('POST', '/api/v1/courses', inst1Headers, { title: 'Reportable Course' }))).data;
    await send('PATCH', `/api/v1/courses/${course.id}`, inst1Headers, { status: 'published' });
    const ch = (await json(await send('POST', `/api/v1/courses/${course.id}/chapters`, inst1Headers, { title: 'Ch 1' }))).data;
    const lesson = (await json(await send('POST', `/api/v1/chapters/${ch.id}/lessons`, inst1Headers, { title: 'Broken Lesson' }))).data;

    // 1. Từ chối lý do rỗng (400) và đối tượng không tồn tại (404)
    const emptyReasonRes = await send('POST', '/api/v1/reports', learnerHeaders, {
      targetType: 'lesson',
      targetId: lesson.id,
      reason: '   ',
    });
    expect(emptyReasonRes.status).toBe(400);
    expect((await json(emptyReasonRes)).error.code).toBe('EMPTY_REPORT_REASON');

    const missingTargetRes = await send('POST', '/api/v1/reports', learnerHeaders, {
      targetType: 'course',
      targetId: randomUUID(),
      reason: 'Spam course',
    });
    expect(missingTargetRes.status).toBe(404);

    // 2. Học viên gửi báo cáo hợp lệ -> 201, status = pending
    const createReportRes = await send('POST', '/api/v1/reports', learnerHeaders, {
      targetType: 'lesson',
      targetId: lesson.id,
      reason: 'Video playback link is broken',
    });
    expect(createReportRes.status).toBe(201);
    const report = (await json(createReportRes)).data;
    expect(report.status).toBe('pending');
    expect(report.targetType).toBe('lesson');
    expect(report.targetId).toBe(lesson.id);

    // 3. Chặn quyền truy cập endpoint quản trị đối với Learner và Instructor (403)
    expect((await send('GET', '/api/v1/admin/reports', learnerHeaders)).status).toBe(403);
    expect((await send('GET', '/api/v1/admin/reports', inst1Headers)).status).toBe(403);
    expect((await send('PATCH', `/api/v1/admin/reports/${report.id}`, learnerHeaders, { status: 'resolved' })).status).toBe(403);

    // 4. Admin xem danh sách pending -> thấy báo cáo vừa tạo
    const pendingList = await json(await send('GET', '/api/v1/admin/reports?status=pending', adminHeaders));
    const foundPending = pendingList.data.find((r: any) => r.id === report.id);
    expect(foundPending).toBeDefined();
    expect(foundPending.reporterName).toBeDefined();

    // 5. Admin xử lý báo cáo -> chuyển sang resolved và lưu ghi chú
    const resolveRes = await send('PATCH', `/api/v1/admin/reports/${report.id}`, adminHeaders, {
      status: 'resolved',
      resolutionNote: 'Instructor has been notified to replace the video URL.',
    });
    expect(resolveRes.status).toBe(200);
    const resolvedReport = (await json(resolveRes)).data;
    expect(resolvedReport.status).toBe('resolved');
    expect(resolvedReport.resolutionNote).toBe('Instructor has been notified to replace the video URL.');
    expect(resolvedReport.resolvedBy).toBeTruthy();

    // 6. Lọc theo status=resolved thấy báo cáo, status=pending không còn nữa
    const resolvedList = await json(await send('GET', '/api/v1/admin/reports?status=resolved', adminHeaders));
    expect(resolvedList.data.some((r: any) => r.id === report.id)).toBe(true);

    const pendingAfter = await json(await send('GET', '/api/v1/admin/reports?status=pending', adminHeaders));
    expect(pendingAfter.data.some((r: any) => r.id === report.id)).toBe(false);

    // 7. Xử lý report ID không tồn tại -> 404
    const notFoundRes = await send('PATCH', `/api/v1/admin/reports/${randomUUID()}`, adminHeaders, {
      status: 'dismissed',
    });
    expect(notFoundRes.status).toBe(404);
  });
});
