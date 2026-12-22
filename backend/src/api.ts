/// @html

// Каркас шаблона API: проверяем, что файл собирается, лежит на стенде и отдаёт JSON.
const action = Request.Query.GetOptProperty("action", "");

Request.RespContentType = "application/json";
Response.Write(tools.object_to_text({
  ok: true,
  action: action,
  user_id: Request.Session.GetOptProperty("cur_user_id", ""),
}, "json"));
