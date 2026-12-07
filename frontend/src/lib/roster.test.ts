import { describe, expect, it } from 'vitest'
import { parseRoster } from './roster'

describe('parseRoster', () => {
  it('parses tab-separated rows; a seats column makes a driver', () => {
    const { rows, errors } = parseRoster('张三\t858-111-2222\t男\t123 Main St, San Diego\n李四\t858-333-4444\t女\t9 Elm St\t3')
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { name: '张三', phone: '858-111-2222', gender: 'M', address: '123 Main St, San Diego' },
      { name: '李四', phone: '858-333-4444', gender: 'F', address: '9 Elm St', seats: 3 },
    ])
  })

  it('parses comma-separated rows with a quoted address', () => {
    const { rows } = parseRoster('王五,858-555-6666,F,"1 A St, San Diego, CA"')
    expect(rows[0]).toEqual({ name: '王五', phone: '858-555-6666', gender: 'F', address: '1 A St, San Diego, CA' })
  })

  it('skips blank lines and a header row', () => {
    const { rows, errors } = parseRoster('姓名\t电话\t性别\t地址\n\n赵六\t1\tM\tX St\n')
    expect(errors).toEqual([])
    expect(rows.map((r) => r.name)).toEqual(['赵六'])
  })

  it('reports a bad gender with its line number', () => {
    const { rows, errors } = parseRoster('赵六\t1\tM\tX St\n钱七\t2\tx\tY St')
    expect(rows).toHaveLength(1)
    expect(errors).toEqual([{ line: 2, message: '第 2 行：性别只能是 男/女' }])
  })

  it('reports too few columns and bad seats', () => {
    const { errors } = parseRoster('孙八\t1\t男\nA\t1\t男\tZ St\t9')
    expect(errors.map((e) => e.message)).toEqual([
      '第 1 行：至少需要 姓名、电话、性别、地址 四列',
      '第 2 行：座位数应为 1–4',
    ])
  })

  it('accepts full-width Chinese commas (address keeps its English commas)', () => {
    const { rows, errors } = parseRoster('张三，858-111-2222，男，9500 Gilman Dr, La Jolla, CA 92093\n李四，858-333-4444，女，3300 Nobel Dr, San Diego, CA 92122，4')
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { name: '张三', phone: '858-111-2222', gender: 'M', address: '9500 Gilman Dr, La Jolla, CA 92093' },
      { name: '李四', phone: '858-333-4444', gender: 'F', address: '3300 Nobel Dr, San Diego, CA 92122', seats: 4 },
    ])
  })

  it('accepts a vertical bar', () => {
    expect(parseRoster('王五 | 858-5 | F | 1 A St, San Diego').rows[0]).toEqual({ name: '王五', phone: '858-5', gender: 'F', address: '1 A St, San Diego' })
  })

  it('plain commas: the address is everything between gender and an optional trailing seat count', () => {
    const { rows } = parseRoster('赵六,858-6,男,8775 Costa Verde Blvd, San Diego, CA 92122\n钱七,858-7,女,4545 La Jolla Village Dr, San Diego, CA 92122,3')
    expect(rows[0]).toEqual({ name: '赵六', phone: '858-6', gender: 'M', address: '8775 Costa Verde Blvd, San Diego, CA 92122' })
    expect(rows[1]).toEqual({ name: '钱七', phone: '858-7', gender: 'F', address: '4545 La Jolla Village Dr, San Diego, CA 92122', seats: 3 })
  })
})
