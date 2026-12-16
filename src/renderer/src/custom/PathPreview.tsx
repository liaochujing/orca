import { Button } from '@/components/ui/button'
import { requestDeskPanel } from './DeskPanel'
import { shellEscapePath } from '../../../shared/shell/launch/shell-path-quoting'

export function previewPaths(paths: string[], allowUpload = false) {
  return requestDeskPanel<'insert' | 'cd' | 'upload'>(
    '插入 WSL 路径',
    '请确认转换结果。插入后由你按回车执行。',
    (finish) => (
      <>
        <pre className="max-h-52 overflow-auto scrollbar-sleek whitespace-pre-wrap break-all rounded-md bg-muted p-3 font-mono text-xs">
          {paths.map((path) => shellEscapePath(path, 'posix')).join(' ')}
        </pre>
        <div className="flex flex-wrap justify-end gap-2">
          {allowUpload && (
            <Button variant="ghost" onClick={() => finish('upload')}>
              仍按原方式上传
            </Button>
          )}
          {paths.length === 1 && (
            <Button variant="outline" onClick={() => finish('cd')}>
              插入 cd 命令
            </Button>
          )}
          <Button onClick={() => finish('insert')}>插入路径</Button>
        </div>
      </>
    )
  )
}
