import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Dropdown,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Result,
  Row,
  Select,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd'
import {
  ArrowLeftOutlined,
  CalendarOutlined,
  CarOutlined,
  CrownOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  KeyOutlined,
  MoreOutlined,
  PlusOutlined,
  UndoOutlined,
  UserAddOutlined,
} from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { api, errorMessage } from '../../api/client'
import PageHeader from '../../components/PageHeader'
import TempPasswordModal, { type Credential } from '../../components/TempPasswordModal'
import {
  DEPOSIT_STATUS,
  RESIDENCY_COLOR,
  RESIDENCY_LABEL,
  type Contract,
  type ContractMember,
  type InvoiceList,
} from '../../types'
import { formatDate, formatMoney, formatPhone, moneyInputProps, toApiDate } from '../../utils/format'

type Dialog =
  | { kind: 'terms' }
  | { kind: 'addMember' }
  | { kind: 'notice'; member: ContractMember }
  | { kind: 'handover'; member: ContractMember }
  | { kind: 'vehicle'; member: ContractMember }
  | { kind: 'deposit' }
  | { kind: 'settle' }
  | null

/** Quản lý: chi tiết một hợp đồng và mọi thao tác trên người ở, tiền cọc. */
export default function ContractDetailPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { message, modal } = App.useApp()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [credentials, setCredentials] = useState<Credential[] | null>(null)
  const [form] = Form.useForm()

  const key = ['contract', id]
  const {
    data: contract,
    isLoading,
    error,
  } = useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<Contract>(`/contracts/${id}`)).data,
  })

  /** Mọi thao tác: gọi API, cập nhật lại dữ liệu, báo thành công, đóng hộp thoại. */
  const action = useMutation({
    mutationFn: async ({ run }: { run: () => Promise<unknown>; success: string }) => run(),
    onSuccess: (_, { success }) => {
      message.success(success)
      setDialog(null)
      queryClient.invalidateQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: ['contracts'] })
      queryClient.invalidateQueries({ queryKey: ['rooms'] })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  // Hook phải gọi trước mọi lệnh return sớm
  const settleDeductions: { amount?: number }[] = Form.useWatch('deductions', form) ?? []

  // Hợp đồng đã kết thúc: kiểm tra còn hóa đơn nháp / chưa thanh toán đủ trước khi quyết toán cọc
  const billing = useQuery({
    queryKey: ['invoices', 'contract', id],
    enabled: contract?.status === 'ENDED',
    queryFn: async () =>
      (
        await api.get<InvoiceList>('/invoices', {
          params: { buildingId: contract!.buildingId, contractId: id, pageSize: 100 },
        })
      ).data,
  })
  const owing = (billing.data?.items ?? []).filter((i) => ['UNPAID', 'PARTIAL', 'OVERDUE'].includes(i.status))
  const owedTotal = owing.reduce((sum, i) => sum + i.total - i.paidAmount, 0)
  const draftCount = (billing.data?.items ?? []).filter((i) => i.status === 'DRAFT').length

  if (isLoading) {
    return (
      <div className="page">
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    )
  }
  if (error || !contract) {
    return (
      <div className="page">
        <Result
          status="404"
          title="Không mở được hợp đồng"
          subTitle={errorMessage(error, 'Hợp đồng không tồn tại hoặc bạn không có quyền xem')}
          extra={<Button onClick={() => navigate('/tenants')}>Về danh sách</Button>}
        />
      </div>
    )
  }

  const active = contract.status === 'ACTIVE'
  const staying = contract.members.filter((m) => m.status !== 'LEFT')
  const deposit = contract.deposit
  const isRep = (m: ContractMember) => m.user.id === contract.representative.id

  function openDialog(next: NonNullable<Dialog>) {
    form.resetFields()
    if (next.kind === 'terms') {
      form.setFieldsValue({
        rent: contract!.rent,
        endDate: contract!.endDate ? dayjs(contract!.endDate) : null,
        noticeDays: contract!.noticeDays,
        note: contract!.note ?? '',
      })
    }
    if (next.kind === 'addMember') form.setFieldsValue({ joinedOn: dayjs() })
    if (next.kind === 'notice') form.setFieldsValue({ plannedLeaveOn: dayjs().add(contract!.noticeDays, 'day') })
    if (next.kind === 'handover') form.setFieldsValue({ leftOn: dayjs() })
    if (next.kind === 'deposit') {
      form.setFieldsValue({
        amount: deposit?.amount ?? contract!.rent,
        receivedOn: dayjs(deposit?.receivedOn ?? undefined),
      })
    }
    if (next.kind === 'settle') form.setFieldsValue({ deductions: [], note: '' })
    setDialog(next)
  }

  function submitDialog(values: Record<string, unknown>) {
    const base = `/contracts/${id}`
    if (!dialog) return
    if (dialog.kind === 'terms') {
      const v = values as { rent: number; endDate: Dayjs | null; noticeDays: number; note: string }
      action.mutate({
        success: 'Đã lưu điều khoản',
        run: () =>
          api.patch(base, {
            rent: v.rent,
            endDate: toApiDate(v.endDate),
            noticeDays: v.noticeDays,
            note: v.note?.trim() || null,
          }),
      })
    }
    if (dialog.kind === 'addMember') {
      const v = values as { fullName: string; phone: string; email?: string; joinedOn: Dayjs }
      action.mutate({
        success: `Đã thêm ${v.fullName}`,
        run: async () => {
          const res = await api.post<{ credentials: Credential[] }>(`${base}/members`, {
            fullName: v.fullName.trim(),
            phone: v.phone,
            email: v.email?.trim() ?? '',
            joinedOn: toApiDate(v.joinedOn),
          })
          if (res.data.credentials.length) setCredentials(res.data.credentials)
        },
      })
    }
    if (dialog.kind === 'notice') {
      const { member } = dialog
      const v = values as { plannedLeaveOn: Dayjs }
      action.mutate({
        success: `Đã ghi nhận ${member.user.fullName} sắp chuyển đi`,
        run: async () => {
          const res = await api.post<{ notice: { lateNotice: boolean; daysNotice: number; requiredDays: number } }>(
            `${base}/members/${member.id}/move-out-notice`,
            { plannedLeaveOn: toApiDate(v.plannedLeaveOn) },
          )
          const n = res.data.notice
          if (n.lateNotice) {
            modal.warning({
              title: 'Báo chuyển đi muộn',
              content: `Chỉ báo trước ${n.daysNotice} ngày, hợp đồng yêu cầu ${n.requiredDays} ngày. Có thể cân nhắc khi quyết toán cọc.`,
            })
          }
        },
      })
    }
    if (dialog.kind === 'handover') {
      const { member } = dialog
      const v = values as { leftOn: Dayjs; newRepresentativeId?: number }
      action.mutate({
        success: `Đã bàn giao, ${member.user.fullName} đã chuyển đi`,
        run: () =>
          api.post(`${base}/members/${member.id}/handover`, {
            leftOn: toApiDate(v.leftOn),
            newRepresentativeId: v.newRepresentativeId,
          }),
      })
    }
    if (dialog.kind === 'vehicle') {
      const { member } = dialog
      const v = values as { plate: string; description?: string }
      action.mutate({
        success: `Đã thêm xe cho ${member.user.fullName}`,
        run: () =>
          api.post('/vehicles', {
            memberId: member.id,
            plate: v.plate,
            description: v.description?.trim() || undefined,
          }),
      })
    }
    if (dialog.kind === 'deposit') {
      const v = values as { amount: number; receivedOn: Dayjs }
      action.mutate({
        success: 'Đã lưu tiền cọc',
        run: () => api.put(`${base}/deposit`, { amount: v.amount, receivedOn: toApiDate(v.receivedOn) }),
      })
    }
    if (dialog.kind === 'settle') {
      const v = values as { deductions?: { reason: string; amount: number }[]; note?: string }
      action.mutate({
        success: 'Đã quyết toán tiền cọc',
        run: () =>
          api.post(`${base}/deposit/settle`, {
            deductions: (v.deductions ?? []).map((d) => ({ reason: d.reason.trim(), amount: d.amount })),
            note: v.note?.trim() || undefined,
          }),
      })
    }
  }

  function confirmSimple(title: string, content: string, success: string, run: () => Promise<unknown>) {
    modal.confirm({
      title,
      content,
      okText: 'Đồng ý',
      cancelText: 'Hủy',
      onOk: () => action.mutateAsync({ run, success }).catch(() => undefined),
    })
  }

  const memberActions = (m: ContractMember) => ({
    items: [
      !isRep(m) && { key: 'rep', icon: <CrownOutlined />, label: 'Đặt làm người đại diện' },
      m.status === 'ACTIVE' && { key: 'notice', icon: <CalendarOutlined />, label: 'Báo chuyển đi' },
      m.status === 'LEAVING' && { key: 'cancel', icon: <UndoOutlined />, label: 'Hủy báo chuyển đi' },
      { key: 'vehicle', icon: <CarOutlined />, label: 'Thêm xe' },
      { key: 'reset', icon: <KeyOutlined />, label: 'Đặt lại mật khẩu' },
      { type: 'divider' as const },
      { key: 'handover', icon: <ExportOutlined />, label: 'Bàn giao (chuyển đi)', danger: true },
    ].filter(Boolean) as NonNullable<Parameters<typeof Dropdown>[0]['menu']>['items'],
    onClick: ({ key: k }: { key: string }) => {
      if (k === 'rep')
        confirmSimple(
          `Đặt ${m.user.fullName} làm người đại diện?`,
          'Người đại diện nhận hóa đơn hằng tháng của phòng.',
          'Đã đổi người đại diện',
          () => api.patch(`/contracts/${id}`, { representativeId: m.user.id }),
        )
      if (k === 'notice') openDialog({ kind: 'notice', member: m })
      if (k === 'cancel')
        confirmSimple(
          `Hủy báo chuyển đi của ${m.user.fullName}?`,
          'Người này trở lại trạng thái Đang ở.',
          'Đã hủy báo chuyển đi',
          () => api.post(`/contracts/${id}/members/${m.id}/cancel-move-out`),
        )
      if (k === 'reset')
        modal.confirm({
          title: `Đặt lại mật khẩu cho ${m.user.fullName}?`,
          content: 'Mật khẩu cũ hết hiệu lực, người này bị đăng xuất khỏi mọi thiết bị.',
          okText: 'Đặt lại',
          cancelText: 'Hủy',
          onOk: async () => {
            try {
              const res = await api.post<{ tempPassword: string }>(`/users/${m.user.id}/reset-password`)
              setCredentials([{ fullName: m.user.fullName, phone: m.user.phone, tempPassword: res.data.tempPassword }])
            } catch (err) {
              message.error(errorMessage(err))
            }
          },
        })
      if (k === 'handover') openDialog({ kind: 'handover', member: m })
      if (k === 'vehicle') openDialog({ kind: 'vehicle', member: m })
    },
  })

  const memberTitle = (m: ContractMember) => (
    <Space size={6} wrap>
      <Typography.Text strong>{m.user.fullName}</Typography.Text>
      {isRep(m) && m.status !== 'LEFT' && <Tag color="cyan">Đại diện</Tag>}
      <Tag color={RESIDENCY_COLOR[m.status]}>{RESIDENCY_LABEL[m.status]}</Tag>
    </Space>
  )
  const memberDetail = (m: ContractMember) =>
    [
      formatPhone(m.user.phone),
      `Vào ở ${formatDate(m.joinedOn)}`,
      m.plannedLeaveOn && m.status === 'LEAVING' && `Dự kiến đi ${formatDate(m.plannedLeaveOn)}`,
      m.leftOn && `Đã đi ${formatDate(m.leftOn)}`,
    ]
      .filter(Boolean)
      .join(' · ')

  const handoverMember = dialog?.kind === 'handover' ? dialog.member : null
  const needNewRep = Boolean(handoverMember && isRep(handoverMember) && staying.length > 1)
  const totalDeducted = settleDeductions.reduce((s, d) => s + (d?.amount ?? 0), 0)

  const dialogTitle: Record<NonNullable<Dialog>['kind'], string> = {
    terms: 'Sửa điều khoản',
    addMember: 'Thêm người ở',
    notice: `Báo chuyển đi — ${dialog?.kind === 'notice' ? dialog.member.user.fullName : ''}`,
    handover: `Bàn giao — ${handoverMember?.user.fullName ?? ''}`,
    vehicle: `Thêm xe — ${dialog?.kind === 'vehicle' ? dialog.member.user.fullName : ''}`,
    deposit: deposit ? 'Sửa tiền cọc' : 'Ghi nhận tiền cọc',
    settle: 'Quyết toán tiền cọc',
  }

  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <Button
        type="link"
        icon={<ArrowLeftOutlined />}
        onClick={() => navigate('/tenants')}
        style={{ paddingInline: 0 }}
      >
        Danh sách hợp đồng
      </Button>
      <PageHeader
        title={`Phòng ${contract.room.code}`}
        description={
          <Tag color={active ? 'blue' : 'default'}>
            {active ? 'Đang hiệu lực' : `Đã kết thúc ${formatDate(contract.endedAt)}`}
          </Tag>
        }
        extra={
          active && (
            <Space wrap>
              <Button icon={<EditOutlined />} onClick={() => openDialog({ kind: 'terms' })}>
                Sửa điều khoản
              </Button>
              <Button type="primary" icon={<UserAddOutlined />} onClick={() => openDialog({ kind: 'addMember' })}>
                Thêm người
              </Button>
            </Space>
          )
        }
      />

      {!active && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Hợp đồng đã kết thúc"
          description="Chốt số điện nước cuối và phát hành hóa đơn cuối của tháng rời đi, rồi mới quyết toán tiền cọc."
          action={
            <Button
              size="small"
              type="primary"
              onClick={() => {
                const lastLeft = contract.members
                  .map((m) => m.leftOn)
                  .filter(Boolean)
                  .sort()
                  .at(-1)
                navigate(`/billing?period=${dayjs(lastLeft ?? contract.endedAt).format('YYYY-MM')}`)
              }}
            >
              Chốt số cuối
            </Button>
          }
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title={`Người ở (${staying.length})`}>
            <List
              dataSource={contract.members}
              locale={{ emptyText: 'Chưa có ai' }}
              renderItem={(m) => (
                <List.Item
                  style={{ paddingInline: 0, opacity: m.status === 'LEFT' ? 0.6 : 1 }}
                  actions={
                    active && m.status !== 'LEFT'
                      ? [
                          <Dropdown key="more" menu={memberActions(m)} trigger={['click']}>
                            <Button icon={<MoreOutlined />} aria-label={`Thao tác với ${m.user.fullName}`} />
                          </Dropdown>,
                        ]
                      : []
                  }
                >
                  <List.Item.Meta title={memberTitle(m)} description={memberDetail(m)} />
                </List.Item>
              )}
            />
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card title="Điều khoản">
              <Descriptions column={1} size="small">
                <Descriptions.Item label="Giá phòng">{formatMoney(contract.rent)}/tháng</Descriptions.Item>
                <Descriptions.Item label="Bắt đầu">{formatDate(contract.startDate)}</Descriptions.Item>
                <Descriptions.Item label="Kết thúc dự kiến">{formatDate(contract.endDate)}</Descriptions.Item>
                <Descriptions.Item label="Báo trước khi đi">{contract.noticeDays} ngày</Descriptions.Item>
                <Descriptions.Item label="Người đại diện">{contract.representative.fullName}</Descriptions.Item>
                {contract.note && <Descriptions.Item label="Ghi chú">{contract.note}</Descriptions.Item>}
              </Descriptions>
            </Card>

            <Card
              title="Tiền cọc"
              extra={
                deposit && (
                  <Tag color={DEPOSIT_STATUS[deposit.status].color}>{DEPOSIT_STATUS[deposit.status].label}</Tag>
                )
              }
            >
              {!deposit ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa ghi nhận tiền cọc">
                  {active && (
                    <Button icon={<PlusOutlined />} onClick={() => openDialog({ kind: 'deposit' })}>
                      Ghi nhận tiền cọc
                    </Button>
                  )}
                </Empty>
              ) : (
                <Space direction="vertical" style={{ width: '100%' }}>
                  <Descriptions column={1} size="small">
                    <Descriptions.Item label="Số tiền">{formatMoney(deposit.amount)}</Descriptions.Item>
                    <Descriptions.Item label="Ngày nhận">{formatDate(deposit.receivedOn)}</Descriptions.Item>
                    {deposit.status !== 'HOLDING' && (
                      <>
                        {deposit.deductions.map((d) => (
                          <Descriptions.Item key={d.id} label={`Trừ: ${d.reason}`}>
                            −{formatMoney(d.amount)}
                          </Descriptions.Item>
                        ))}
                        <Descriptions.Item label="Đã hoàn lại">
                          <Typography.Text strong>{formatMoney(deposit.refundedAmount)}</Typography.Text>
                        </Descriptions.Item>
                        <Descriptions.Item label="Quyết toán ngày">{formatDate(deposit.settledAt)}</Descriptions.Item>
                      </>
                    )}
                  </Descriptions>
                  {deposit.status === 'HOLDING' && active && (
                    <Button icon={<EditOutlined />} onClick={() => openDialog({ kind: 'deposit' })}>
                      Sửa tiền cọc
                    </Button>
                  )}
                  {deposit.status === 'HOLDING' && !active && (
                    <Button type="primary" block onClick={() => openDialog({ kind: 'settle' })}>
                      Quyết toán tiền cọc
                    </Button>
                  )}
                  {deposit.status === 'HOLDING' && active && (
                    <Typography.Text type="secondary">Quyết toán cọc sau khi mọi người đã bàn giao.</Typography.Text>
                  )}
                </Space>
              )}
            </Card>
          </Space>
        </Col>
      </Row>

      <Modal
        open={dialog !== null}
        title={dialog ? dialogTitle[dialog.kind] : ''}
        okText={dialog?.kind === 'handover' ? 'Xác nhận bàn giao' : 'Lưu'}
        okButtonProps={{ danger: dialog?.kind === 'handover' }}
        cancelText="Hủy"
        onOk={() => form.submit()}
        onCancel={() => setDialog(null)}
        confirmLoading={action.isPending}
        forceRender
      >
        <Form form={form} layout="vertical" requiredMark="optional" onFinish={submitDialog}>
          {dialog?.kind === 'terms' && (
            <>
              <Form.Item
                label="Giá phòng (đ/tháng)"
                name="rent"
                extra="Áp dụng cho các hóa đơn tạo sau khi đổi"
                rules={[{ required: true }]}
              >
                <InputNumber min={0} step={100000} style={{ width: '100%' }} inputMode="numeric" {...moneyInputProps} />
              </Form.Item>
              <Form.Item label="Ngày kết thúc dự kiến" name="endDate">
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} inputReadOnly />
              </Form.Item>
              <Form.Item label="Báo trước khi chuyển đi (ngày)" name="noticeDays" rules={[{ required: true }]}>
                <InputNumber min={0} max={365} style={{ width: '100%' }} inputMode="numeric" />
              </Form.Item>
              <Form.Item label="Ghi chú" name="note">
                <Input.TextArea rows={2} maxLength={1000} />
              </Form.Item>
            </>
          )}

          {dialog?.kind === 'addMember' && (
            <>
              <Form.Item label="Họ tên" name="fullName" rules={[{ required: true, min: 2, message: 'Nhập họ tên' }]}>
                <Input maxLength={100} autoComplete="off" />
              </Form.Item>
              <Form.Item
                label="Số điện thoại"
                name="phone"
                rules={[
                  { required: true, message: 'Nhập số điện thoại' },
                  { pattern: /^(\+?84|0)[\d\s.]{9,13}$/, message: 'Số điện thoại không hợp lệ' },
                ]}
              >
                <Input inputMode="tel" autoComplete="off" />
              </Form.Item>
              <Form.Item label="Email" name="email" rules={[{ type: 'email', message: 'Email không hợp lệ' }]}>
                <Input inputMode="email" autoComplete="off" />
              </Form.Item>
              <Form.Item label="Ngày vào ở" name="joinedOn" rules={[{ required: true }]}>
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} inputReadOnly />
              </Form.Item>
            </>
          )}

          {dialog?.kind === 'notice' && (
            <Form.Item
              label="Ngày chuyển đi dự kiến"
              name="plannedLeaveOn"
              extra={`Hợp đồng yêu cầu báo trước ${contract.noticeDays} ngày.`}
              rules={[{ required: true, message: 'Chọn ngày' }]}
            >
              <DatePicker
                format="DD/MM/YYYY"
                style={{ width: '100%' }}
                inputReadOnly
                disabledDate={(d) => d.isBefore(dayjs(), 'day')}
              />
            </Form.Item>
          )}

          {dialog?.kind === 'handover' && handoverMember && (
            <>
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                message="Sau khi bàn giao"
                description={
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    <li>{handoverMember.user.fullName} chuyển sang “Đã chuyển đi”, chỉ còn xem hóa đơn cũ.</li>
                    <li>Xe của người này bị hủy đăng ký, bài chợ bị gỡ, rời nhóm chat tòa.</li>
                    {staying.length === 1 && <li>Đây là người cuối cùng: hợp đồng kết thúc, phòng về Trống.</li>}
                    <li>Hãy chốt chỉ số điện nước cuối của phòng để tính hóa đơn cuối.</li>
                  </ul>
                }
              />
              <Form.Item label="Ngày rời đi" name="leftOn" rules={[{ required: true }]}>
                <DatePicker
                  format="DD/MM/YYYY"
                  style={{ width: '100%' }}
                  inputReadOnly
                  disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                />
              </Form.Item>
              {needNewRep && (
                <Form.Item
                  label="Người đại diện mới"
                  name="newRepresentativeId"
                  extra="Người đang đi là đại diện phòng, hãy chọn người thay."
                  rules={[{ required: true, message: 'Chọn người đại diện mới' }]}
                >
                  <Select
                    options={staying
                      .filter((m) => m.id !== handoverMember.id)
                      .map((m) => ({ value: m.user.id, label: m.user.fullName }))}
                  />
                </Form.Item>
              )}
            </>
          )}

          {dialog?.kind === 'vehicle' && (
            <>
              <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Xe do quản lý thêm được duyệt luôn." />
              <Form.Item
                label="Biển số"
                name="plate"
                extra="Ví dụ: 29B1-123.45"
                rules={[{ required: true, min: 5, message: 'Nhập biển số' }]}
              >
                <Input maxLength={20} style={{ textTransform: 'uppercase' }} autoComplete="off" />
              </Form.Item>
              <Form.Item label="Mô tả xe" name="description">
                <Input maxLength={100} placeholder="Ví dụ: Wave màu đỏ" />
              </Form.Item>
            </>
          )}

          {dialog?.kind === 'deposit' && (
            <>
              <Form.Item label="Số tiền cọc" name="amount" rules={[{ required: true, message: 'Nhập số tiền' }]}>
                <InputNumber min={0} step={100000} style={{ width: '100%' }} inputMode="numeric" {...moneyInputProps} />
              </Form.Item>
              <Form.Item label="Ngày nhận" name="receivedOn" rules={[{ required: true }]}>
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} inputReadOnly />
              </Form.Item>
            </>
          )}

          {dialog?.kind === 'settle' && deposit && (
            <>
              <Typography.Paragraph>
                Tiền cọc: <strong>{formatMoney(deposit.amount)}</strong>. Thêm các khoản khấu trừ (nếu có).
              </Typography.Paragraph>
              {owing.length > 0 && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message={`Còn ${owing.length} hóa đơn chưa thanh toán đủ: ${formatMoney(owedTotal)}`}
                  description="Nếu người thuê không trả, thêm khoản khấu trừ tương ứng (ví dụ “Nợ hóa đơn tháng 11”)."
                />
              )}
              {draftCount > 0 && (
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message={`Còn ${draftCount} hóa đơn nháp chưa phát hành. Hãy phát hành hóa đơn cuối trước khi quyết toán.`}
                />
              )}
              <Form.List name="deductions">
                {(fields, { add, remove }) => (
                  <>
                    {fields.map((field) => (
                      <Flex key={field.key} gap={8} align="start">
                        <Form.Item
                          name={[field.name, 'reason']}
                          style={{ flex: 2 }}
                          rules={[{ required: true, min: 2, message: 'Nhập lý do' }]}
                        >
                          <Input placeholder="Lý do (hỏng khóa, nợ tiền điện...)" maxLength={200} />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'amount']}
                          style={{ flex: 1 }}
                          rules={[{ required: true, message: 'Số tiền' }]}
                        >
                          <InputNumber
                            min={1}
                            style={{ width: '100%' }}
                            inputMode="numeric"
                            placeholder="Số tiền"
                            {...moneyInputProps}
                          />
                        </Form.Item>
                        <Button
                          icon={<DeleteOutlined />}
                          aria-label="Bỏ khoản này"
                          onClick={() => remove(field.name)}
                        />
                      </Flex>
                    ))}
                    <Button block icon={<PlusOutlined />} onClick={() => add()} style={{ marginBottom: 16 }}>
                      Thêm khoản khấu trừ
                    </Button>
                  </>
                )}
              </Form.List>
              <Alert
                type={totalDeducted > deposit.amount ? 'error' : 'info'}
                message={
                  totalDeducted > deposit.amount
                    ? 'Tổng khấu trừ vượt quá tiền cọc'
                    : `Hoàn lại cho người thuê: ${formatMoney(deposit.amount - totalDeducted)}`
                }
                style={{ marginBottom: 16 }}
              />
              <Form.Item label="Ghi chú" name="note">
                <Input.TextArea rows={2} maxLength={500} />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>

      <TempPasswordModal items={credentials} onClose={() => setCredentials(null)} />
    </div>
  )
}
