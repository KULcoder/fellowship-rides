/** One distinct color per car, by driver order. */
export const CAR_COLORS = ['#2f6fde', '#e0457b', '#13a07a', '#8b5cf6', '#e8743b', '#0e9ab5', '#6b8e23', '#b8478c']
export const carColor = (index: number) => CAR_COLORS[index % CAR_COLORS.length]
export const GENDER_LABEL = { M: '男', F: '女' } as const
