import { Col, Divider, Form, Input, InputNumber, Row, TimePicker, Typography, type FormInstance } from 'antd'
import { HM, type BuildingFormValues } from './buildingFormValues'

/** Form thông tin + cài đặt tòa, dùng chung cho admin (tạo/sửa) và quản lý (Cài đặt tòa). */
export default function BuildingForm({
  form,
  onFinish,
  disabled,
}: {
  form: FormInstance<BuildingFormValues>
  onFinish: (values: BuildingFormValues) => void
  disabled?: boolean
}) {
  return (
    <Form<BuildingFormValues>
      form={form}
      layout="vertical"
      requiredMark="optional"
      onFinish={onFinish}
      disabled={disabled}
    >
      <Form.Item label="Tên tòa" name="name" rules={[{ required: true, whitespace: true, message: 'Nhập tên tòa' }]}>
        <Input placeholder="Ví dụ: Chung cư mini số 12" maxLength={100} />
      </Form.Item>
      <Form.Item label="Địa chỉ" name="address">
        <Input maxLength={200} />
      </Form.Item>

      <Divider orientation="left" plain>
        Hóa đơn và lịch xe
      </Divider>
      <Row gutter={16}>
        <Col xs={24} sm={8}>
          <Form.Item
            label="Hạn thanh toán (ngày)"
            name="invoiceDueDay"
            extra="Ngày trong tháng sau kỳ hóa đơn"
            rules={[{ required: true, message: 'Nhập ngày' }]}
          >
            <InputNumber min={1} max={28} style={{ width: '100%' }} inputMode="numeric" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={10}>
          <Form.Item label="Khung giờ lấy xe buổi sáng" name="pickupRange" rules={[{ required: true }]}>
            <TimePicker.RangePicker format={HM} minuteStep={15} style={{ width: '100%' }} inputReadOnly />
          </Form.Item>
        </Col>
        <Col xs={24} sm={6}>
          <Form.Item label="Giờ chốt danh sách xe" name="pickupCutoff" rules={[{ required: true }]}>
            <TimePicker format={HM} minuteStep={15} style={{ width: '100%' }} inputReadOnly />
          </Form.Item>
        </Col>
      </Row>

      <Divider orientation="left" plain>
        Tài khoản nhận tiền (để tạo mã QR)
      </Divider>
      <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>
        Có thể để trống và điền sau khi tòa có tài khoản ngân hàng.
      </Typography.Paragraph>
      <Row gutter={16}>
        <Col xs={24} sm={8}>
          <Form.Item
            label="Mã ngân hàng (BIN)"
            name="bankBin"
            extra="6 số, ví dụ Vietcombank 970436"
            rules={[{ pattern: /^\d{6}$/, message: 'Mã BIN gồm 6 chữ số' }]}
          >
            <Input inputMode="numeric" maxLength={6} />
          </Form.Item>
        </Col>
        <Col xs={24} sm={8}>
          <Form.Item
            label="Số tài khoản"
            name="bankAccountNo"
            rules={[{ pattern: /^\d{6,20}$/, message: 'Chỉ gồm 6–20 chữ số' }]}
          >
            <Input inputMode="numeric" maxLength={20} />
          </Form.Item>
        </Col>
        <Col xs={24} sm={8}>
          <Form.Item label="Tên chủ tài khoản" name="bankAccountName">
            <Input maxLength={100} placeholder="NGUYEN VAN A" />
          </Form.Item>
        </Col>
      </Row>
    </Form>
  )
}
