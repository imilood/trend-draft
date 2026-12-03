// A player blocked (or unblocked) the bot: stop (or resume) sending them messages.
import { run } from '../lib/db.js';

export default async function (upd) {
  if (upd.chat?.type !== 'private') return;
  const gone = upd.new_chat_member?.status === 'kicked' || upd.new_chat_member?.status === 'left';
  await run`UPDATE users SET muted=${gone ? 1 : 0} WHERE id=${upd.chat.id}`;
}
