// Case-insensitive match of `query` against any of the given values.
export function matchesQuery(query, ...values) {
  const needle = query.trim().toLowerCase()
  return !needle || values.some((value) => String(value ?? '').toLowerCase().includes(needle))
}
