export const flat = null;

export async function request(path,body,signal) {
  const response = await fetch('./api/'+path,{
    method:body?'POST':'GET',signal,
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok || !result) throw new Error(result?.error || 'Não foi possível concluir. Tente de novo.');
  return result;
}

export async function emailAction(action, data) {
  let response;
  try {
    response = await fetch(`./api/email/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
  } catch {
    throw new Error('Falha de conexão. Tente novamente.');
  }
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'O serviço de e-mail está indisponível.');
  }
}
