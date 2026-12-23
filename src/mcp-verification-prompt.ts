// The unique name is only a harmless read filter. No authentication data, scene
// labels, scripts, object data or private paths are copied or retained.
export function verificationPrompt(name:string,locale:string) {
  const request=JSON.stringify({name,limit:1});
  return locale==="ru"
    ? 'Используй только MCP Tersivo: вызови инструмент scene_query с точными аргументами '+request+'. Ничего не изменяй. Пустая выборка нормальна. Ответь только номером ревизии из результата. Если инструмент недоступен, так и скажи.'
    : 'Use only the Tersivo MCP server. Call scene_query with exactly '+request+'. Do not change anything. Zero matching objects is expected. Reply only with the revision from the result. If the tool is unavailable, say so.';
}
