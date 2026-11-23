import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Modal,
  Row,
  Space,
  Statistic,
  Steps,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd'
import { DownloadOutlined, FileExcelOutlined, InboxOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import PageHeader from '../../components/PageHeader'
import type { Credential } from '../../components/TempPasswordModal'
import { formatPhone } from '../../utils/format'

interface RowError {
  sheet: string
  row: number
  message: string
}

interface Preview {
  summary: {
    newRooms: number
    existingRooms: number
    contracts: number
    people: number
    newAccounts: number
    errors: number
  }
  errors: RowError[]
  contracts: { roomCode: string; members: { fullName: string; isRepresentative: boolean; returning: boolean }[] }[]
}

type ImportedCredential = Credential & { roomCode: string }

const SHEET_LABEL: Record<string, string> = { Phong: 'Phòng', NguoiThue: 'Người thuê', '-': 'File' }

/** Tải file Blob về máy với tên cho trước. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** Danh sách mật khẩu tạm ra CSV (có BOM để Excel đọc đúng tiếng Việt). */
function downloadCredentials(items: ImportedCredential[]) {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`
  const lines = [
    ['Phòng', 'Họ tên', 'Số điện thoại', 'Mật khẩu tạm'],
    ...items.map((c) => [c.roomCode, c.fullName, c.phone, c.tempPassword]),
  ]
  const csv = '﻿' + lines.map((l) => l.map(escape).join(',')).join('\r\n')
  saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'mat-khau-tam.csv')
}

/** Quản lý: nhập hàng loạt phòng và người thuê từ file Excel. */
export default function ImportPage() {
  const { message, modal } = App.useApp()
  const navigate = useNavigate()
  const { buildingId } = useCurrentBuilding()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<Preview | null>(null)
  const [credentials, setCredentials] = useState<ImportedCredential[] | null>(null)

  const form = (f: File) => {
    const data = new FormData()
    data.append('file', f)
    return data
  }

  const template = useMutation({
    mutationFn: async () =>
      (await api.get('/imports/template', { params: { buildingId }, responseType: 'blob' })).data as Blob,
    onSuccess: (blob) => saveBlob(blob, 'mau-nhap-phong-nguoi-thue.xlsx'),
    onError: (err) => message.error(errorMessage(err)),
  })

  const preview = useMutation({
    mutationFn: async (f: File) =>
      (await api.post<Preview>('/imports/preview', form(f), { params: { buildingId } })).data,
    onSuccess: setResult,
    onError: (err) => {
      setResult(null)
      message.error(errorMessage(err))
    },
  })

  const commit = useMutation({
    mutationFn: async (f: File) =>
      (await api.post<{ credentials: ImportedCredential[] }>('/imports/commit', form(f), { params: { buildingId } }))
        .data,
    onSuccess: (data) => {
      // Phòng và hợp đồng mới phải hiện ngay ở các trang danh sách
      queryClient.invalidateQueries({ queryKey: ['rooms'] })
      queryClient.invalidateQueries({ queryKey: ['contracts'] })
      message.success('Đã nhập xong')
      setCredentials(data.credentials)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const s = result?.summary
  const ok = Boolean(result && s && s.errors === 0)
  const step = credentials ? 3 : ok ? 2 : file ? 1 : 0

  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <PageHeader
        title="Nhập từ Excel"
        description="Dùng khi bắt đầu dùng hệ thống: nhập một lần toàn bộ phòng và người đang ở."
      />

      <Steps
        current={step}
        size="small"
        style={{ marginBottom: 24 }}
        items={[{ title: 'Tải file mẫu' }, { title: 'Tải file lên' }, { title: 'Kiểm tra' }, { title: 'Hoàn tất' }]}
      />

      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Card title="1. Tải file mẫu và điền">
          <Typography.Paragraph>
            File mẫu có trang <strong>Phong</strong> (danh sách phòng) và <strong>NguoiThue</strong> (người đang ở, mỗi
            người một dòng). Trang <strong>HuongDan</strong> có ví dụ cách điền.
          </Typography.Paragraph>
          <Button icon={<DownloadOutlined />} loading={template.isPending} onClick={() => template.mutate()}>
            Tải file mẫu (.xlsx)
          </Button>
        </Card>

        <Card title="2. Tải file đã điền lên">
          <Upload.Dragger
            accept=".xlsx"
            maxCount={1}
            showUploadList={false}
            beforeUpload={(f) => {
              if (f.size > 2 * 1024 * 1024) {
                message.error('File quá lớn (tối đa 2MB)')
                return Upload.LIST_IGNORE
              }
              setFile(f)
              setCredentials(null)
              preview.mutate(f)
              return false // không tự tải lên, mình tự gửi
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined aria-hidden />
            </p>
            <p className="ant-upload-text">Bấm hoặc kéo file Excel (.xlsx) vào đây</p>
            <p className="ant-upload-hint">Hệ thống chỉ kiểm tra, chưa lưu gì cho đến khi bạn bấm “Nhập”.</p>
          </Upload.Dragger>
          {file && (
            <Typography.Text style={{ display: 'block', marginTop: 12 }}>
              <FileExcelOutlined aria-hidden /> {file.name}
              {preview.isPending && ' — đang kiểm tra...'}
            </Typography.Text>
          )}
        </Card>

        {result && s && (
          <Card title="3. Kết quả kiểm tra">
            <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
              {(
                [
                  ['Phòng mới', s.newRooms],
                  ['Phòng đã có', s.existingRooms],
                  ['Hợp đồng', s.contracts],
                  ['Người ở', s.people],
                  ['Tài khoản mới', s.newAccounts],
                  ['Lỗi', s.errors],
                ] as const
              ).map(([label, value]) => (
                <Col key={label} xs={12} sm={8} md={4}>
                  <Statistic
                    title={label}
                    value={value}
                    valueStyle={label === 'Lỗi' && value > 0 ? { color: '#dc2626' } : undefined}
                  />
                </Col>
              ))}
            </Row>

            {s.errors > 0 ? (
              <>
                <Alert
                  type="error"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message={`Còn ${s.errors} lỗi. Sửa trong file Excel rồi tải lên lại.`}
                />
                <Table<RowError>
                  size="small"
                  rowKey={(e) => `${e.sheet}-${e.row}-${e.message}`}
                  dataSource={result.errors}
                  pagination={result.errors.length > 20 ? { pageSize: 20 } : false}
                  scroll={{ x: true }}
                  columns={[
                    { title: 'Trang', render: (_, e) => SHEET_LABEL[e.sheet] ?? e.sheet, width: 110 },
                    { title: 'Dòng', dataIndex: 'row', width: 70 },
                    { title: 'Lỗi', dataIndex: 'message' },
                  ]}
                />
              </>
            ) : (
              <>
                <Alert type="success" showIcon style={{ marginBottom: 12 }} message="File hợp lệ, sẵn sàng nhập." />
                <Space size={[6, 6]} wrap style={{ marginBottom: 16 }}>
                  {result.contracts.map((c) => (
                    <Tag key={c.roomCode} color="blue">
                      {c.roomCode}: {c.members.length} người
                    </Tag>
                  ))}
                </Space>
                <div>
                  <Button
                    type="primary"
                    size="large"
                    loading={commit.isPending}
                    disabled={Boolean(credentials)}
                    onClick={() =>
                      modal.confirm({
                        title: `Nhập ${s.contracts} hợp đồng, ${s.newAccounts} tài khoản mới?`,
                        content: 'Sau khi nhập, mật khẩu tạm của từng người chỉ hiện một lần.',
                        okText: 'Nhập',
                        cancelText: 'Hủy',
                        onOk: () => file && commit.mutateAsync(file).catch(() => undefined),
                      })
                    }
                  >
                    Nhập dữ liệu
                  </Button>
                </div>
              </>
            )}
          </Card>
        )}
      </Space>

      <Modal
        open={Boolean(credentials)}
        title={`Đã nhập xong · ${credentials?.length ?? 0} tài khoản mới`}
        width={720}
        maskClosable={false}
        onCancel={() => navigate('/tenants')}
        footer={[
          <Button key="csv" icon={<DownloadOutlined />} onClick={() => credentials && downloadCredentials(credentials)}>
            Tải danh sách (CSV)
          </Button>,
          <Button key="done" type="primary" onClick={() => navigate('/tenants')}>
            Xong
          </Button>,
        ]}
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="Mật khẩu tạm chỉ hiện một lần"
          description="Tải danh sách để phát cho từng người. Đưa xong thì xóa file đó đi — ai cầm file cũng đăng nhập được."
        />
        <Table<ImportedCredential>
          size="small"
          rowKey="phone"
          dataSource={credentials ?? []}
          pagination={false}
          scroll={{ y: 360, x: true }}
          columns={[
            { title: 'Phòng', dataIndex: 'roomCode', width: 80 },
            { title: 'Họ tên', dataIndex: 'fullName' },
            { title: 'SĐT', render: (_, c) => formatPhone(c.phone), width: 130 },
            {
              title: 'Mật khẩu tạm',
              width: 140,
              render: (_, c) => (
                <Typography.Text style={{ fontFamily: 'monospace', fontWeight: 600 }}>{c.tempPassword}</Typography.Text>
              ),
            },
          ]}
        />
      </Modal>
    </div>
  )
}
