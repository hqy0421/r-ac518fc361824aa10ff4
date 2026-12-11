import {byteLabel, element, empty, metric, table, timeLabel} from '../ui/dom.js';
import {groupStats} from './budget.js';
import {correctPanelDescription} from './geometry.js';

function section(title, key) {
  const heading = element('h3', {}, title);
  const content = element('div', {dataset: {labReport: key}});
  const node = element('section', {class: 'lab-report'}, heading, content);
  return {node, content};
}

function content(part, children) {
  part.content.replaceChildren(...children);
}

function groupMetrics(stats, support) {
  return element('dl', {class: 'metrics'},
    metric(stats.count, '记录次数'),
    metric(timeLabel(stats.median), '双帧中位数'),
    metric(timeLabel(stats.max), '最慢双帧'),
    metric(support ? stats.longTasks : '不可用', '长任务观测')
  );
}

function offset(neighbor) {
  if (!neighbor) return '无';
  const x = neighbor.horizontal == null ? '—' : neighbor.horizontal + ' px';
  const y = neighbor.vertical == null ? '—' : neighbor.vertical + ' px';
  return neighbor.entryId + ' · 横 ' + x + ' / 纵 ' + y;
}

export function createLabReport() {
  const runs = section('组切换的实测', 'runs');
  const layout = section('当前版面采样', 'layout');
  const geometry = section('邻格量尺', 'neighbors');
  const trail = section('焦点试走', 'walk');
  const resources = section('本次实验资源', 'resources');

  function reset() {
    content(runs, [empty('可录下一组或连测三组。')]);
    content(geometry, [empty('先在校样中选中控件，再核对邻格。')]);
    content(trail, [empty('还没有试走。')]);
  }

  reset();
  return {
    element: element('div', {class: 'lab-reports'},
      runs.node, layout.node, geometry.node, trail.node, resources.node
    ),
    reset,
    pending() {
      content(runs, [element('p', {}, '正在等待 Chromium 帧采样…')]);
    },
    samples(items, supportsLongTasks) {
      const stats = groupStats(items);
      if (!stats) {
        content(runs, [empty('没有记录。')]);
        return;
      }
      const rows = items.map(item => [
        item.sequence,
        item.target.title,
        item.observation.groupLabel,
        item.observation.layout.controls,
        timeLabel(item.dispatch),
        timeLabel(item.first),
        timeLabel(item.interval),
        timeLabel(item.settled)
      ]);
      content(runs, [
        groupMetrics(stats, supportsLongTasks),
        table(['记录', '请求组', '上帧校样', '控件', '提交同步', '首帧', '帧间隔', '双帧'], rows)
      ]);
    },
    layout(snapshot) {
      const rect = snapshot.scroller;
      const viewSize = Math.round(rect.width) + ' × ' + Math.round(rect.height);
      const details = element('p', {class: 'muted'},
        correctPanelDescription(snapshot) + ' · 校样视口 ' + viewSize + ' · 滚动 ' +
        Math.round(snapshot.scrollTop) + ' px');
      content(layout, [
        element('dl', {class: 'metrics'},
          metric(snapshot.cards, '校样条目'),
          metric(snapshot.controls, 'DOM 控件'),
          metric(snapshot.positioned, '有布局盒'),
          metric(snapshot.onScreen, '栏下可见')
        ),
        details
      ]);
    },
    neighbors(result) {
      if (!result) {
        content(geometry, [empty('当前视图无邻格。')]);
        return;
      }
      content(geometry, [
        element('p', {}, '基点 ' + result.anchor + ' · ' + result.field),
        table(['上一邻格', '下一邻格'], [[offset(result.previous), offset(result.next)]])
      ]);
    },
    walk(total, landed, duration) {
      content(trail, [
        element('p', {}, '尝试 ' + total + ' 处，耗时 ' + timeLabel(duration)),
        element('p', {}, landed ? '最终停靠 ' + landed.caption : '没有停靠')
      ]);
    },
    resources(snapshot, navigation, receipt) {
      const first = receipt?.phase === 'first-open' ? receipt : null;
      const base = first ?? {
        entries: snapshot.resources.map(resource => ({
          path: resource.path,
          startedMs: resource.start,
          elapsedMs: resource.duration,
          bytes: resource.decoded,
          transfer: resource.transfer,
          delivery: resource.transfer > 0 ? '传输' : '缓存或复用'
        })),
        decodedBytes: snapshot.bytes,
        transferredBytes: snapshot.resources.reduce((sum, entry) => sum + entry.transfer, 0),
        ageMs: snapshot.age,
        navigationMs: navigation
      };
      const rows = base.entries.map(entry => [
        entry.path,
        timeLabel(entry.startedMs),
        timeLabel(entry.elapsedMs),
        byteLabel(entry.bytes),
        byteLabel(entry.transfer)
      ]);
      const phase = [
        element('p', {class: 'muted'},
          '首开记录于 ' + timeLabel(base.ageMs) + ' · 文档就绪 ' + timeLabel(base.navigationMs) +
          ' · 采集组 ' + (base.groupId ?? '未记录') + ' · 传输 ' + byteLabel(base.transferredBytes))
      ];
      const reopen = receipt?.reopen ?? null;
      const acquiredRows = reopen
        ? reopen.acquired
          .filter(entry => entry.delivery === '重开新取' || entry.delivery === '重开重取')
          .map(entry => [
            entry.path,
            entry.delivery,
            timeLabel(entry.startedMs),
            byteLabel(entry.bytes),
            byteLabel(entry.transfer)
          ])
        : [];
      if (reopen) {
        phase.push(element('p', {class: 'muted'},
          '重开记录于 ' + timeLabel(reopen.ageMs) + ' · 复用 ' + reopen.reusedCount +
          ' 项，未再下载 · 首开后新取 ' + reopen.acquiredCount + ' 项（本次 ' +
          reopen.latestNewCount + ' 项）'));
      } else {
        phase.push(element('p', {class: 'muted'}, '下次打开会单独记录复用，不改写首开证据。'));
      }
      content(resources, [
        element('dl', {class: 'metrics'},
          metric(base.entries.length, '脚本请求'),
          metric(byteLabel(base.decodedBytes), '解码体积'),
          metric(timeLabel(base.ageMs), '导航至记录'),
          metric(timeLabel(base.navigationMs), '文档就绪')
        ),
        ...phase,
        rows.length ? table(['本地资源', '请求开始', '耗时', '内容', '传输'], rows) :
          empty('没有读取到脚本资源记录。'),
        acquiredRows.length
          ? table(['首开后新取', '来源', '请求开始', '内容', '传输'], acquiredRows, '重开新增')
          : null
      ]);
    }
  };
}
