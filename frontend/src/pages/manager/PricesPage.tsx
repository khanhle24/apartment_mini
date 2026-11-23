import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  InputNumber,
  List,
  Row,
  Skeleton,
  Space,
  Typography,
} from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import PageHeader from '../../components/PageHeader'
import { PRICE_FIELDS, type PriceCode, type PriceTable } from '../../types'
import { formatMoney, formatPeriod, moneyInputProps } from '../../utils/format'

/** Đơn giá gợi ý cho tòa chưa có bảng giá */
const SUGGESTED: Record<PriceCode, number> = {
  ELECTRICITY: 3800,
  WATER: 30000,
  HYGIENE: 25000,
  PARKING: 75000,
  LAUNDRY: 50000,
  INTERNET: 75000,
  ELEVATOR: 25000,
}

type Values = Record<PriceCode, number> & { effectiveFrom: Dayjs }

/** Quản lý: bảng giá dịch vụ của tòa, có tháng bắt đầu áp dụng. Hóa đơn đã phát hành giữ giá cũ. */
export default function PricesPage() {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [form] = Form.useForm<Values>()

  const { data, isLoading } = useQuery({
    queryKey: ['prices', buildingId],
    enabled: Boolean(buildingId),
    queryFn: async () => (await api.get<PriceTable>('/prices', { params: { buildingId } })).data,
  })

  const minMonth = data?.minEffectiveFrom ? dayjs(data.minEffectiveFrom).startOf('month') : null
  const empty = data && Object.keys(data.current).length === 0

  useEffect(() => {
    if (!data) return
    form.setFieldsValue({
      ...SUGGESTED,
      ...data.current,
      // Mặc định: tháng hiện tại, hoặc tháng sớm nhất được phép nếu đã có hóa đơn phát hành
      effectiveFrom: minMonth && minMonth.isAfter(dayjs(), 'month') ? minMonth : (minMonth ?? dayjs()).startOf('month'),
    })
  }, [data, form, minMonth])

  const save = useMutation({
    mutationFn: async (values: Values) => {
      const { effectiveFrom, ...prices } = values
      return (
        await api.put<{ redrafted: number }>('/prices', {
          buildingId,
          effectiveFrom: effectiveFrom.format('YYYY-MM'),
          prices,
        })
      ).data
    },
    onSuccess: (result, values) => {
      message.success(
        `Đã lưu bảng giá từ tháng ${values.effectiveFrom.format('MM/YYYY')}` +
          (result.redrafted ? ` · tính lại ${result.redrafted} hóa đơn nháp` : ''),
      )
      queryClient.invalidateQueries({ queryKey: ['prices', buildingId] })
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['billing-board'] })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHeader
        title="Bảng giá"
        description="Đơn giá các khoản tính vào hóa đơn hằng tháng. Đổi giá không làm thay đổi hóa đơn đã phát hành."
      />

      {empty && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Tòa chưa có bảng giá"
          description="Kiểm tra các đơn giá gợi ý bên dưới rồi bấm Lưu để có thể tạo hóa đơn."
        />
      )}

      <Card>
        {isLoading || !data ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : (
          <Form<Values> form={form} layout="vertical" requiredMark={false} onFinish={(values) => save.mutate(values)}>
            <Row gutter={16}>
              {PRICE_FIELDS.map((field) => (
                <Col key={field.code} xs={24} sm={12}>
                  <Form.Item
                    label={field.label}
                    name={field.code}
                    extra={field.unit}
                    rules={[{ required: true, message: 'Nhập đơn giá' }]}
                  >
                    <InputNumber
                      min={0}
                      max={10_000_000}
                      style={{ width: '100%' }}
                      inputMode="numeric"
                      {...moneyInputProps}
                    />
                  </Form.Item>
                </Col>
              ))}
            </Row>
            <Typography.Paragraph type="secondary" style={{ marginTop: -4 }}>
              Tiền phòng không nằm trong bảng giá: lấy theo hợp đồng của từng phòng.
            </Typography.Paragraph>
            <Form.Item
              label="Áp dụng từ tháng"
              name="effectiveFrom"
              extra={
                minMonth
                  ? `Đã phát hành hóa đơn đến kỳ trước, nên giá mới chỉ áp dụng từ tháng ${minMonth.format('MM/YYYY')} trở đi. Giá đã hẹn sau tháng này sẽ được thay thế.`
                  : 'Giá đã hẹn sau tháng này sẽ được thay thế.'
              }
              rules={[{ required: true, message: 'Chọn tháng áp dụng' }]}
            >
              <DatePicker
                picker="month"
                format="MM/YYYY"
                allowClear={false}
                inputReadOnly
                style={{ width: 200 }}
                disabledDate={(d) => Boolean(minMonth && d.isBefore(minMonth, 'month'))}
              />
            </Form.Item>
            <Button type="primary" htmlType="submit" size="large" loading={save.isPending}>
              Lưu bảng giá
            </Button>
          </Form>
        )}
      </Card>

      {data && data.upcoming.length > 0 && (
        <Card title="Giá đã hẹn" style={{ marginTop: 16 }}>
          <List
            dataSource={data.upcoming}
            renderItem={(u) => (
              <List.Item style={{ paddingInline: 0 }}>
                <Space direction="vertical" size={2}>
                  <Typography.Text strong>Từ tháng {formatPeriod(u.validFrom)}</Typography.Text>
                  <Typography.Text type="secondary">
                    {PRICE_FIELDS.map((f) => `${f.label} ${formatMoney(u.prices[f.code])}`).join(' · ')}
                  </Typography.Text>
                </Space>
              </List.Item>
            )}
          />
        </Card>
      )}
    </div>
  )
}
