// Разбор строк формы выполняется до обращения к преобразователям.
export function finiteNumber(value) {
  if (!Number.isFinite(value)) {
    throw new TypeError('Для преобразования требуется конечное число.');
  }
  return value;
}

export function finiteResult(value) {
  if (!Number.isFinite(value)) {
    throw new RangeError('Результат преобразования вне числового диапазона.');
  }
  return value;
}
