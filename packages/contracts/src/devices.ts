import { z } from 'zod/v4'

export const DeviceIdInput = z.object({ deviceId: z.uuid() })
export const DeviceRenameInput = z.object({ deviceId: z.uuid(), name: z.string().trim().min(1).max(40) })

export type DeviceIdInput = z.infer<typeof DeviceIdInput>
export type DeviceRenameInput = z.infer<typeof DeviceRenameInput>
