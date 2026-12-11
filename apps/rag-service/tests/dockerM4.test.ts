import { expect, test } from "bun:test";

test.skipIf(process.env.M4_DOCKER_TEST !== "1")("M4 Docker server verifies M1 JWT, M2 enrollment, persists chat and feedback", async () => {
  const m4 = "http://127.0.0.1:4004";
  const api = "http://127.0.0.1:8000/api/v1";
  expect((await fetch(m4+"/health").catch(() => null))?.status).toBe(200);
  function post(url:string, body:object, token?:string) {
    return fetch(url,{method:"POST",headers:{"content-type":"application/json",...(token ? {authorization:"Bearer "+token} : {})},body:JSON.stringify(body)});
  }
  const user = await post(api+"/auth/register",{email:crypto.randomUUID()+"@example.test",fullName:"M4 Test",password:crypto.randomUUID()+"Aa1!"});
  expect(user.status).toBe(201);
  const token=(await user.json()).data.accessToken;
  const courseId="2189cd4b-303c-596d-9bb2-daa6dc082143";
  expect((await post(m4+"/conversations",{courseId},token)).status).toBe(403);
  expect((await post(api+"/courses/"+courseId+"/enroll",{},token)).status).toBe(201);
  const conversation=await post(m4+"/conversations",{courseId},token);
  expect(conversation.status).toBe(201);
  const path=m4+"/conversations/"+(await conversation.json()).data.id+"/messages";
  const reply=await post(path,{question:"What is the capital of Portugal?"},token);
  expect(reply.status, reply.ok ? undefined : await reply.clone().text()).toBe(200);
  const {message}= (await reply.json()).data;
  expect(message).toMatchObject({status:"out_of_scope",citations:[]});
  expect((await post(m4+"/messages/"+message.id+"/feedback",{rating:"helpful"},token)).status).toBe(200);
  const history=await fetch(path,{headers:{authorization:"Bearer "+token}});
  expect((await history.json()).data[1]).toMatchObject({id:message.id,rating:"helpful"});
},60000);
