// O mesmo vocabulário é usado no chat, na triagem e na validação do servidor.
export const categories = {
  epic: 'Novo épico',
  work: 'Política ou trabalho',
  task: 'Tarefa',
  stakeholder: 'Interessado',
  material: 'Leitura ou vídeo',
  adjustment: 'Ajuste',
  other: 'Outra sugestão',
};

export function acceptsParent(kind, item) {
  if (!item || kind === 'epic') return false;
  if (kind === 'work') return item.kind === 'epic' || item.plan === true;
  if (kind === 'task') return item.kind === 'work';
  return true;
}
