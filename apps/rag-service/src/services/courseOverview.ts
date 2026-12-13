// A programming class and a teaching class share a name. Match the object
// of an overview request so that subject questions still use similarity.
const englishOverviewPatterns = [
  /\bsummari[sz]e (?:this |the |my |our )?(?:whole |entire )?(?:course|class)\b/,
  /\b(?:overview|summary|topics) (?:of|for|in|covered in|are covered in) (?:this |the |my |our )?(?:course|class)\b/,
  /\b(?:course|class) (?:overview|summary|topics|syllabus)\b/,
  /\bwhat (?:does|will) (?:this|the|my|our) (?:course|class) (?:cover|teach)\b/,
  /\bwhat (?:will|do) (?:i|we) (?:learn|study|cover) in (?:this|the|my|our) (?:course|class)\b/,
];

export function asksForCourseOverview(question: string): boolean {
  const text = question.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/đ/g, "d").replace(/\s+/g, " ");
  const course = /\b(mon hoc|khoa hoc|hoc phan|mon nay|khoa nay)\b/;
  const overview = /\b(tong hop|tong quan|tom tat|kien thuc chinh|noi dung chinh|chu de|hoc (nhung )?gi)\b/;
  return (course.test(text) && overview.test(text)) ||
    englishOverviewPatterns.some(pattern => pattern.test(text));
}

export const OVERVIEW_CHUNKS = 12;
