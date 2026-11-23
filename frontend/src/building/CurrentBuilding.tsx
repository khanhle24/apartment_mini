import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'

/**
 * Tòa đang thao tác. Quản lý phụ trách nhiều tòa chọn ở thanh trên cùng; người thuê luôn là tòa đang ở.
 * Chỉ dùng để chọn dữ liệu hiển thị — quyền thật luôn được server kiểm tra.
 */
interface CurrentBuildingState {
  buildingId: number | null
  setBuildingId: (id: number) => void
}

const Ctx = createContext<CurrentBuildingState>({ buildingId: null, setBuildingId: () => undefined })
const STORAGE_KEY = 'cc.currentBuilding'

function readStored() {
  try {
    return Number(localStorage.getItem(STORAGE_KEY)) || null
  } catch {
    return null
  }
}

export function CurrentBuildingProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const [selected, setSelected] = useState<number | null>(readStored)
  const ids = useMemo(() => profile?.buildings.map((b) => b.id) ?? [], [profile])

  // Tòa đã lưu không còn trong phạm vi (đổi tài khoản, bị gỡ phân công) → dùng tòa đầu tiên
  const buildingId = selected && ids.includes(selected) ? selected : (ids[0] ?? null)

  useEffect(() => {
    if (!buildingId) return
    try {
      localStorage.setItem(STORAGE_KEY, String(buildingId))
    } catch {
      /* trình duyệt chặn lưu trữ: bỏ qua */
    }
  }, [buildingId])

  const value = useMemo(() => ({ buildingId, setBuildingId: setSelected }), [buildingId])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useCurrentBuilding = () => useContext(Ctx)
