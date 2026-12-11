import {byteLabel, element, table, timeLabel} from '../ui/dom.js';

function summarizeRecords(records) {
  let annotations = 0;
  let questions = 0;
  let changes = 0;
  for (const record of records) {
    if (record.disposition === 'question') questions++;
    const note = record.fields.find(field => field.name === 'note');
    if (note?.proposed.trim()) annotations++;
    if (record.fields.some(field => field.original !== field.proposed)) changes++;
  }
  return {annotations, questions, changes};
}

function describePagination(records, pages) {
  const distributed = pages.flatMap(page => page.ids);
  const equalLength = records.length === distributed.length;
  const consistent = equalLength && records.every((record, index) => record.id === distributed[index]);
  return consistent ? '页次顺序与交接条目一致' : '交接条目与页次顺序不一致';
}

function resourceReview(receipt) {
  if (!receipt) return element('p', {class: 'muted'}, '交接包未附本次实验资源收据。');
  const rows = receipt.entries.map(entry => [
    entry.path,
    timeLabel(entry.startedMs),
    byteLabel(entry.bytes),
    byteLabel(entry.transfer),
    entry.delivery
  ]);
  const caption = receipt.entries.length + ' 项，解码 ' + byteLabel(receipt.decodedBytes) +
    '，传输 ' + byteLabel(receipt.transferredBytes);
  const scope = '首开采于 ' + receipt.groupId + ' · ' +
    new Intl.DateTimeFormat('zh-CN', {timeStyle: 'medium'}).format(new Date(receipt.gatheredAt));
  const unknown = receipt.unmeasurableCount
    ? element('p', {}, receipt.unmeasurableCount + ' 项缺少内容体积') : null;
  const reopen = receipt.reopen ? reopenReview(receipt.reopen) : null;
  return element('details', {class: 'handoff-resources'},
    element('summary', {}, '实验资源收据'),
    element('p', {}, caption),
    element('p', {class: 'muted'}, scope),
    unknown,
    rows.length ? table(['路径', '开始', '内容体积', '传输', '交付状态'], rows) : null,
    reopen
  );
}

function reopenReview(reopen) {
  const when = new Intl.DateTimeFormat('zh-CN', {timeStyle: 'medium'})
    .format(new Date(reopen.gatheredAt));
  const reusedRows = reopen.reused.map(entry => [
    entry.path,
    byteLabel(entry.bytes),
    byteLabel(entry.firstTransfer),
    '复用，未再传输'
  ]);
  const freshRows = reopen.acquired
    .filter(entry => entry.delivery === '重开新取' || entry.delivery === '重开重取')
    .map(entry => [
      entry.path,
      entry.delivery,
      byteLabel(entry.bytes),
      byteLabel(entry.transfer)
    ]);
  return element('div', {class: 'handoff-reopen'},
    element('p', {}, '重开 ' + reopen.groupId + ' · ' + when + ' · 复用 ' + reopen.reusedCount +
      ' 项，首开传输不再计入；首开后新取 ' + reopen.acquiredCount + ' 项，合计 ' +
      byteLabel(reopen.acquiredBytes) + ' / ' + byteLabel(reopen.acquiredTransfer)),
    reusedRows.length ? table(['复用路径', '内容体积', '首开传输', '重开状态'], reusedRows) : null,
    freshRows.length ? table(['首开后新取', '来源', '内容体积', '传输'], freshRows) : null
  );
}

export function reviewHandoff(records, pages, receipt) {
  const stats = summarizeRecords(records);
  return element('div', {},
    element('ul', {class: 'handoff-check-list'},
      element('li', {}, records.length + ' 条待交接，含 ' + stats.questions + ' 条疑点'),
      element('li', {}, stats.changes + ' 条拟改与原值不同，' + stats.annotations + ' 条附校注'),
      element('li', {}, describePagination(records, pages))
    ),
    resourceReview(receipt)
  );
}
