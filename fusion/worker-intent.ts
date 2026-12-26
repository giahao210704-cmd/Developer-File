// Only a single person number may cross the HCM boundary.
const workerPrefix =
  /^(?:show worker |worker |nhân viên |xem nhân viên |社員番号\s*|従業員\s*|الموظف |عرض الموظف )/i
export function isWorkerRequest(input: string) {
  return workerPrefix.test(input.trim())
}
export function workerNumber(input: string) {
  const value = input
    .trim()
    .replace(workerPrefix, '')
    .replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 1632))
  return value.match(/^([0-9]{1,16})[?؟。]?$/)?.[1] ?? ''
}
