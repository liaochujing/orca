import { desktopCopy } from '@/custom/desktop-copy'
import { Button } from '@/components/ui/button'
import { requestDeskPanel } from './DeskPanel'
import { shellEscapePath } from '../../../shared/shell/launch/shell-path-quoting'

export function previewPaths(paths: string[], allowUpload = false) {
  return requestDeskPanel<'insert' | 'cd' | 'upload'>(
    desktopCopy('insertPath'),
    desktopCopy('confirmPath'),
    (finish) => (
      <>
        <pre className="max-h-52 overflow-auto scrollbar-sleek whitespace-pre-wrap break-all rounded-md bg-muted p-3 font-mono text-xs">
          {paths.map((path) => shellEscapePath(path, 'posix')).join(' ')}
        </pre>
        <div className="flex flex-wrap justify-end gap-2">
          {allowUpload && (
            <Button variant="ghost" onClick={() => finish('upload')}>
              {desktopCopy('upload')}
            </Button>
          )}
          {paths.length === 1 && (
            <Button variant="outline" onClick={() => finish('cd')}>
              {desktopCopy('cd')}
            </Button>
          )}
          <Button onClick={() => finish('insert')}>{desktopCopy('path')}</Button>
        </div>
      </>
    )
  )
}
