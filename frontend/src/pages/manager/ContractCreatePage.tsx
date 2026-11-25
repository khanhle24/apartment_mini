import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Flex,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
  Space,
  Switch,
  Typography,
} from 'antd'
import { ApartmentOutlined, DeleteOutlined, UserAddOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import { EmptyState, MoneyInput, PageHeader } from '../../components/ui'
import TempPasswordModal, { type Credential } from '../../components/TempPasswordModal'
import type { Contract, RoomList } from '../../types'
import { moneyInputProps, toApiDate } from '../../utils/format'

interface MemberValues {
  fullName: string
  phone: string
  email?: string
}

interface Values {
  roomId: number
  rent: number
  startDate: Dayjs
  endDate?: Dayjs | null
  noticeDays: number
  hasDeposit: boolean
  depositAmount?: number
  depositReceivedOn?: Dayjs
  note?: string
  members: MemberValues[]
  repIndex: number
}

const PHONE_RULE = { pattern: /^(\+?84|0)[\d\s.]{9,13}$/, message: 'Số điện thoại không hợp lệ' }

/** Quản lý: tạo hợp đồng cho phòng trống, kèm tài khoản cho từng người ở. */
export default function ContractCreatePage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const { buildingId } = useCurrentBuilding()
  const [form] = Form.useForm<Values>()
  const queryClient = useQueryClient()
  const [created, setCreated] = useState<{ contract: Contract; credentials: Credential[] } | null>(null)

  const rooms = useQuery({
    queryKey: ['rooms', buildingId, 'VACANT'],
    enabled: Boolean(buildingId),
    queryFn: async () =>
      (await api.get<RoomList>('/rooms', { params: { buildingId, status: 'VACANT', pageSize: 100 } })).data,
  })

  const save = useMutation({
    mutationFn: async (v: Values) => {
      const body = {
        roomId: v.roomId,
        rent: v.rent,
        startDate: toApiDate(v.startDate),
        endDate: toApiDate(v.endDate),
        noticeDays: v.noticeDays,
        note: v.note?.trim() || undefined,
        deposit:
          v.hasDeposit && v.depositAmount
            ? { amount: v.depositAmount, receivedOn: toApiDate(v.depositReceivedOn ?? v.startDate) }
            : undefined,
        members: v.members.map((m, i) => ({
          fullName: m.fullName.trim(),
          phone: m.phone,
          email: m.email?.trim() ?? '',
          isRepresentative: i === v.repIndex,
        })),
      }
      return (await api.post<{ contract: Contract; credentials: Credential[] }>('/contracts', body)).data
    },
    onSuccess: (data) => {
      // Phòng chuyển sang "Đang thuê", danh sách hợp đồng có thêm một dòng
      queryClient.invalidateQueries({ queryKey: ['rooms'] })
      queryClient.invalidateQueries({ queryKey: ['contracts'] })
      message.success(`Đã tạo hợp đồng phòng ${data.contract.room.code}`)
      if (data.credentials.length) setCreated(data)
      else navigate(`/tenants/${data.contract.id}`, { replace: true })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const vacant = rooms.data?.items ?? []
  const hasDeposit = Form.useWatch('hasDeposit', form)
  const members = Form.useWatch('members', form) ?? []

  if (rooms.data && vacant.length === 0) {
    return (
      <div className="page page--narrow">
        <PageHeader title="Tạo hợp đồng" />
        <Card>
          <EmptyState
            icon={<ApartmentOutlined />}
            title="Không còn phòng trống"
            description="Thêm phòng hoặc bàn giao phòng cũ trước khi tạo hợp đồng."
            action={<Button onClick={() => navigate('/rooms')}>Đến trang Phòng</Button>}
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="page page--narrow">
      <PageHeader
        title="Tạo hợp đồng"
        description="Mỗi người ở sẽ có một tài khoản đăng nhập bằng số điện thoại. Người đại diện nhận hóa đơn hằng tháng."
      />

      <Form<Values>
        form={form}
        layout="vertical"
        requiredMark="optional"
        scrollToFirstError
        initialValues={{
          startDate: dayjs(),
          noticeDays: 30,
          hasDeposit: true,
          depositReceivedOn: dayjs(),
          members: [{ fullName: '', phone: '', email: '' }],
          repIndex: 0,
        }}
        onFinish={(v) => save.mutate(v)}
      >
        <Card title="Phòng và điều khoản" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item label="Phòng trống" name="roomId" rules={[{ required: true, message: 'Chọn phòng' }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Chọn phòng"
                  loading={rooms.isLoading}
                  options={vacant.map((r) => ({ value: r.id, label: r.code }))}
                  onChange={(id) => {
                    const room = vacant.find((r) => r.id === id)
                    if (room?.defaultRent && !form.getFieldValue('rent')) {
                      form.setFieldsValue({ rent: room.defaultRent, depositAmount: room.defaultRent })
                    }
                  }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Giá phòng (đ/tháng)"
                name="rent"
                rules={[{ required: true, message: 'Nhập giá phòng' }]}
              >
                <MoneyInput min={0} step={100000} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item label="Ngày bắt đầu" name="startDate" rules={[{ required: true, message: 'Chọn ngày' }]}>
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} inputReadOnly />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item
                label="Ngày kết thúc dự kiến"
                name="endDate"
                dependencies={['startDate']}
                rules={[
                  ({ getFieldValue }) => ({
                    validator: (_, value: Dayjs | null) =>
                      !value || value.isAfter(getFieldValue('startDate'), 'day')
                        ? Promise.resolve()
                        : Promise.reject(new Error('Phải sau ngày bắt đầu')),
                  }),
                ]}
              >
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} inputReadOnly />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item label="Báo trước khi chuyển đi (ngày)" name="noticeDays" rules={[{ required: true }]}>
                <InputNumber min={0} max={365} style={{ width: '100%' }} inputMode="numeric" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label="Ghi chú" name="note">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
        </Card>

        <Card
          title="Tiền cọc"
          extra={
            <Form.Item name="hasDeposit" valuePropName="checked" noStyle>
              <Switch checkedChildren="Có" unCheckedChildren="Không" aria-label="Có tiền cọc" />
            </Form.Item>
          }
          style={{ marginBottom: 16 }}
        >
          {hasDeposit ? (
            <Row gutter={16}>
              <Col xs={24} sm={12}>
                <Form.Item
                  label="Số tiền cọc"
                  name="depositAmount"
                  rules={[{ required: true, message: 'Nhập số tiền' }]}
                >
                  <InputNumber
                    min={0}
                    step={100000}
                    style={{ width: '100%' }}
                    inputMode="numeric"
                    {...moneyInputProps}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item label="Ngày nhận cọc" name="depositReceivedOn">
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} inputReadOnly />
                </Form.Item>
              </Col>
            </Row>
          ) : (
            <Typography.Text type="secondary">Không thu tiền cọc. Có thể thêm sau ở trang hợp đồng.</Typography.Text>
          )}
        </Card>

        <Card title="Người ở" style={{ marginBottom: 16 }}>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="Người đã từng thuê ở tòa (đã chuyển đi) sẽ được dùng lại tài khoản cũ, không cấp mật khẩu mới."
          />
          <Form.Item name="repIndex" noStyle>
            <Radio.Group style={{ width: '100%' }}>
              <Form.List name="members">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" size={12} style={{ width: '100%' }}>
                    {fields.map((field, index) => (
                      <div key={field.key}>
                        {index > 0 && <Divider style={{ margin: '0 0 12px' }} />}
                        <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
                          <Radio value={index}>Người đại diện</Radio>
                          {fields.length > 1 && (
                            <Button
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              aria-label={`Bỏ người thứ ${index + 1}`}
                              onClick={() => {
                                // Giữ đúng người đại diện khi các dòng phía sau dồn lên
                                const rep: number = form.getFieldValue('repIndex')
                                remove(field.name)
                                if (rep === index) form.setFieldValue('repIndex', 0)
                                else if (rep > index) form.setFieldValue('repIndex', rep - 1)
                              }}
                            >
                              Bỏ
                            </Button>
                          )}
                        </Flex>
                        <Row gutter={12}>
                          <Col xs={24} sm={8}>
                            <Form.Item
                              label="Họ tên"
                              name={[field.name, 'fullName']}
                              rules={[{ required: true, min: 2, message: 'Nhập họ tên' }]}
                            >
                              <Input maxLength={100} autoComplete="off" />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={8}>
                            <Form.Item
                              label="Số điện thoại"
                              name={[field.name, 'phone']}
                              rules={[{ required: true, message: 'Nhập số điện thoại' }, PHONE_RULE]}
                            >
                              <Input inputMode="tel" autoComplete="off" />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={8}>
                            <Form.Item
                              label="Email"
                              name={[field.name, 'email']}
                              rules={[{ type: 'email', message: 'Email không hợp lệ' }]}
                            >
                              <Input inputMode="email" autoComplete="off" />
                            </Form.Item>
                          </Col>
                        </Row>
                      </div>
                    ))}
                    <Button
                      block
                      icon={<UserAddOutlined />}
                      onClick={() => add({ fullName: '', phone: '', email: '' })}
                      disabled={fields.length >= 20}
                    >
                      Thêm người ở
                    </Button>
                  </Space>
                )}
              </Form.List>
            </Radio.Group>
          </Form.Item>
        </Card>

        <Flex gap={12} justify="flex-end" wrap>
          <Button onClick={() => navigate('/tenants')}>Hủy</Button>
          <Button type="primary" htmlType="submit" loading={save.isPending}>
            Tạo hợp đồng{members.length > 1 ? ` cho ${members.length} người` : ''}
          </Button>
        </Flex>
      </Form>

      <TempPasswordModal
        items={created?.credentials ?? null}
        onClose={() => created && navigate(`/tenants/${created.contract.id}`, { replace: true })}
      />
    </div>
  )
}
