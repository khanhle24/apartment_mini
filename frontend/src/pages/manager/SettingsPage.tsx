import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Card, Form, Skeleton } from 'antd'
import { api, errorMessage } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import BuildingForm from '../../components/BuildingForm'
import { toFormValues, toPayload, type BuildingFormValues } from '../../components/buildingFormValues'
import PageHeader from '../../components/PageHeader'
import BankWebhookCard from './BankWebhookCard'
import type { Building } from '../../types'

/** Quản lý: thông tin và cài đặt của tòa đang chọn. Đơn giá dịch vụ nằm ở trang Bảng giá. */
export default function SettingsPage() {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [form] = Form.useForm<BuildingFormValues>()

  const { data, isLoading } = useQuery({
    queryKey: ['building', buildingId],
    enabled: Boolean(buildingId),
    queryFn: async () => (await api.get<Building>(`/buildings/${buildingId}`)).data,
  })

  useEffect(() => {
    if (data) form.setFieldsValue(toFormValues(data))
  }, [data, form])

  const save = useMutation({
    mutationFn: (values: BuildingFormValues) => api.patch(`/buildings/${buildingId}`, toPayload(values)),
    onSuccess: () => {
      message.success('Đã lưu cài đặt tòa')
      queryClient.invalidateQueries({ queryKey: ['building', buildingId] })
      queryClient.invalidateQueries({ queryKey: ['buildings'] })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHeader
        title="Cài đặt tòa"
        description="Thông tin tòa, hạn thanh toán, giờ lấy xe và tài khoản nhận tiền. Đơn giá dịch vụ chỉnh ở mục Bảng giá."
      />
      <Card>
        {isLoading || !data ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : (
          <>
            <BuildingForm form={form} onFinish={(values) => save.mutate(values)} />
            <Button type="primary" size="large" loading={save.isPending} onClick={() => form.submit()}>
              Lưu cài đặt
            </Button>
          </>
        )}
      </Card>
      {buildingId && <BankWebhookCard buildingId={buildingId} hasAccount={Boolean(data?.bankAccountNo)} />}
    </div>
  )
}
