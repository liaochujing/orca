import { expect, it } from 'vitest'
import { pathVariants, wslSpelling } from './wsl-paths'
it('translates only the same WSL distro, including drive roots and literal Linux backslashes', () => {
  expect(pathVariants('D:\\资料 1\\a.txt', '/mnt/d', 'Ubuntu')).toEqual({
    linux: '/mnt/d/资料 1/a.txt',
    win: 'D:\\资料 1\\a.txt',
    relative: '资料 1/a.txt'
  })
  expect(pathVariants('/home/repo2/a\\b', '/home/repo', 'Ubuntu')).toEqual({
    linux: '/home/repo2/a\\b',
    win: '\\\\wsl.localhost\\Ubuntu\\home\\repo2\\a\uf05cb',
    relative: null
  })
  expect(wslSpelling('\\\\wsl$\\ubuntu\\home\\me', 'Ubuntu')).toBe('/home/me')
  for (const path of [
    '\\\\wsl$\\Debian\\home',
    '\\\\server\\share',
    'D:\\..\\outside',
    'D:\\x\nls',
    'D:foo'
  ]) {
    expect(wslSpelling(path, 'Ubuntu')).toBeNull()
  }
})
