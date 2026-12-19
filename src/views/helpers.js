// Formatting helpers available in every EJS view as `fmt`.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '';
}

export function formatDateTime(value) {
  return value ? dateTimeFormat.format(new Date(value)) : '';
}

export function formatMoney(amount, currency) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-GB', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}

export function formatSalary(salary) {
  if (!salary || (salary.min === undefined && salary.max === undefined) || (salary.min === null && salary.max === null)) return 'Salary not given';
  const currency = salary.currency || 'INR';
  if (salary.min != null && salary.max != null) return `${formatMoney(salary.min, currency)} – ${formatMoney(salary.max, currency)}`;
  if (salary.min != null) return `From ${formatMoney(salary.min, currency)}`;
  return `Up to ${formatMoney(salary.max, currency)}`;
}

export function capitalise(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}
