// Tạo cuộc chat 1-1 giữa người đang đăng nhập (client từ loginAs) và một người dùng khác.
export async function createDirectConversation(client, other) {
  const res = await client.agent
    .post('/api/chat/direct')
    .set({ Authorization: `Bearer ${client.token}` })
    .send({ userId: other.id })
  if (res.status !== 200) throw new Error(`Không mở được chat riêng: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.id
}
