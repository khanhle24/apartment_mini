import { useEffect } from 'react'
import { useMutation } from '@tanstack/react-query'
import { App, Button, Col, Form, Input, InputNumber, Row, Switch, Typography } from 'antd'
import { ResponsiveModal } from '../../../components/ui'
import { api, errorMessage } from '../../../api/client'
import type { BoardRow } from '../../../types'

interface Replacement {
  on?: boolean
  oldFinal?: number
  newStart?: number
}

interface Values {
  electricOld?: number
  waterOld?: number
  electricNew?: number
  waterNew?: number
  electric?: Replacement
  water?: Replacement
  note?: string
}

/** Lượng dùng để xem trước (server tính lại và kiểm tra lần nữa khi lưu). */
function usage(old: number | undefined, now: number | undefined, replacement?: Replacement) {
  if (old == null || now == null) return null
  if (replacement?.on) {
    if (replacement.oldFinal == null || replacement.newStart == null) return null
    return replacement.oldFinal - old + (now - replacement.newStart)
  }
  return now - old
}

function Meter({
  name,
  title,
  unit,
  old,
  locked,
}: {
  name: 'electric' | 'water'
  title: string
  unit: string
  old?: number
  locked: boolean
}) {
  const oldField = name === 'electric' ? 'electricOld' : 'waterOld'
  const newField = name === 'electric' ? 'electricNew' : 'waterNew'
  const replacing = Form.useWatch([name, 'on'])
  return (
    <div style={{ marginBottom: 8 }}>
      <Typography.Text strong>{title}</Typography.Text>
      <Row gutter={12} style={{ marginTop: 8 }}>
        <Col span={12}>
          {locked ? (
            <Form.Item label="Số cũ">
              <Typography.Text style={{ fontSize: 16, lineHeight: '40px' }}>{old}</Typography.Text>
            </Form.Item>
          ) : (
            <Form.Item
              label="Số cũ"
              name={oldField}
              extra="Phòng chưa có chỉ số nào: nhập số đồng hồ lúc người thuê bắt đầu ở"
              rules={[{ required: true, message: 'Nhập số cũ' }]}
            >
              <InputNumber min={0} style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
          )}
        </Col>
        <Col span={12}>
          <Form.Item label={`Số mới (${unit})`} name={newField} rules={[{ required: true, message: 'Nhập số mới' }]}>
            <InputNumber min={0} style={{ width: '100%' }} inputMode="numeric" autoFocus={name === 'electric'} />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item name={[name, 'on']} valuePropName="checked" style={{ marginBottom: 8 }}>
        <Switch size="small" checkedChildren="Thay đồng hồ" unCheckedChildren="Thay đồng hồ" />
      </Form.Item>
      {replacing && (
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              label="Số cuối đồng hồ cũ"
              name={[name, 'oldFinal']}
              rules={[{ required: true, message: 'Nhập số' }]}
            >
              <InputNumber min={0} style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label="Số đầu đồng hồ mới"
              name={[name, 'newStart']}
              rules={[{ required: true, message: 'Nhập số' }]}
            >
              <InputNumber min={0} style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
          </Col>
        </Row>
      )}
    </div>
  )
}

/** Hộp thoại nhập chỉ số điện nước của một hợp đồng trong kỳ. */
export default function ReadingModal({
  row,
  period,
  hasNext,
  onClose,
  onSaved,
}: {
  row: BoardRow | null
  period: string
  hasNext: boolean
  onClose: () => void
  onSaved: (goNext: boolean) => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<Values>()
  const values = Form.useWatch([], form) as Values | undefined
  const locked = Boolean(row?.previous)

  useEffect(() => {
    if (!row) return
    form.resetFields()
    const r = row.reading
    form.setFieldsValue({
      electricOld: r?.electricOld,
      waterOld: r?.waterOld,
      electricNew: r?.electricNew,
      waterNew: r?.waterNew,
      note: r?.note ?? '',
    })
  }, [row, form])

  const save = useMutation({
    mutationFn: async ({ v }: { v: Values; goNext: boolean }) => {
      const rep = (r?: Replacement) => (r?.on ? { oldFinal: r.oldFinal, newStart: r.newStart } : undefined)
      return (
        await api.put('/billing/readings', {
          contractId: row!.contractId,
          period,
          electricNew: v.electricNew,
          waterNew: v.waterNew,
          ...(locked ? {} : { electricOld: v.electricOld, waterOld: v.waterOld }),
          electricReplacement: rep(v.electric),
          waterReplacement: rep(v.water),
          note: v.note?.trim() || undefined,
        })
      ).data
    },
    onSuccess: (_, { goNext }) => {
      message.success(`Đã lưu chỉ số phòng ${row?.room.code}`)
      onSaved(goNext)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const electricOld = locked ? row?.previous?.electric : values?.electricOld
  const waterOld = locked ? row?.previous?.water : values?.waterOld
  const eUsed = usage(electricOld, values?.electricNew, values?.electric)
  const wUsed = usage(waterOld, values?.waterNew, values?.water)
  const bad = (n: number | null) => n != null && n < 0

  const submit = (goNext: boolean) =>
    form
      .validateFields()
      .then((v) => save.mutate({ v, goNext }))
      .catch(() => undefined)

  return (
    <ResponsiveModal
      open={Boolean(row)}
      title={row ? `Chốt số phòng ${row.room.code}` : ''}
      onCancel={onClose}
      confirmLoading={save.isPending}
      forceRender
      footer={[
        <Button key="cancel" onClick={onClose}>
          Hủy
        </Button>,
        hasNext && (
          <Button key="next" disabled={save.isPending} onClick={() => submit(true)}>
            Lưu & phòng tiếp theo
          </Button>
        ),
        <Button key="ok" type="primary" loading={save.isPending} onClick={() => submit(false)}>
          Lưu
        </Button>,
      ]}
    >
      <Form<Values> form={form} layout="vertical" requiredMark={false} onFinish={() => submit(false)}>
        <Meter name="electric" title="Điện" unit="số" old={row?.previous?.electric} locked={locked} />
        <Meter name="water" title="Nước" unit="khối" old={row?.previous?.water} locked={locked} />
        <Typography.Paragraph
          style={{
            background: 'var(--color-primary-soft)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-xs) var(--space-sm)',
            marginBottom: 16,
          }}
          type={bad(eUsed) || bad(wUsed) ? 'danger' : undefined}
        >
          Điện dùng: <strong>{eUsed ?? '—'}</strong> số · Nước dùng: <strong>{wUsed ?? '—'}</strong> khối
          {(bad(eUsed) || bad(wUsed)) && ' — số mới nhỏ hơn số cũ. Nếu đã thay đồng hồ, hãy bật “Thay đồng hồ”.'}
        </Typography.Paragraph>
        <Form.Item label="Ghi chú" name="note" style={{ marginBottom: 0 }}>
          <Input maxLength={200} placeholder="Không bắt buộc" />
        </Form.Item>
      </Form>
    </ResponsiveModal>
  )
}
