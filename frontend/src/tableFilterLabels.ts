const labels: Record<string, string> = {
  merchant_clean: 'Merchant', category: 'Category', subcategory: 'Sub', source: 'Account', amount: 'Amount',
}

function describe(model: any): string {
  if (model.conditions?.length) return model.conditions.map(describe).join(` ${model.operator || 'AND'} `)
  const operator = ({ contains: 'contains', notContains: 'does not contain', equals: 'is', notEqual: 'is not',
    startsWith: 'starts with', endsWith: 'ends with', lessThan: '<', lessThanOrEqual: '≤', greaterThan: '>',
    greaterThanOrEqual: '≥', inRange: 'between', blank: 'is blank', notBlank: 'is not blank' } as Record<string, string>)[model.type] ?? model.type ?? ''
  return [operator, model.filter ?? model.dateFrom, model.filterTo != null ? `and ${model.filterTo}` : model.dateTo ? `and ${model.dateTo}` : ''].filter(value => value !== undefined && value !== '').join(' ')
}

export function tableFilterLabel(column: string, model: unknown): string {
  return `Table · ${labels[column] ?? column}: ${describe(model)}`
}
