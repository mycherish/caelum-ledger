import { restoreBackup } from '../src/services/backup'
import { readLedgerSnapshot } from '../src/services/ledger-snapshot'

// 不涉及并发的旧版文件兼容性测试也必须先预览当前账本。冲突测试直接调用生产入口。
export async function restoreWithPreview(file: unknown) {
  const { token } = await readLedgerSnapshot()
  return restoreBackup(file, token)
}
