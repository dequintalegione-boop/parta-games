import { optionQuote } from './binary-market.js';

export const quoteText = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3, useGrouping: false });
export const timeText = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const price = (value) => quoteText.format(value / 1000);

export function setupOptionChart(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let view, pointer;

  function draw() {
    if (!view || canvas.hidden) return;
    const { market, seed, second, interval, candles, average, orders } = view;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const left = 14, right = width - 63, top = 23, bottom = height - 31;
    const candleSeconds = interval === 60 ? 4 : interval / 30;
    const start = candles ? Math.floor((second - interval) / candleSeconds) * candleSeconds : second - interval;
    const end = second + Math.max(6, Math.floor(interval * .12));
    const series = Array.from({ length: second - start + 1 }, (_, step) => optionQuote(market, seed, start + step));
    const latest = series.at(-1);
    const entries = orders.filter((order) => order.market === market).slice(-4);
    const displayed = [...series, ...entries.map((order) => order.entry)];
    const padding = Math.max(25, (Math.max(...displayed) - Math.min(...displayed)) * .16);
    const low = Math.min(...displayed) - padding;
    const high = Math.max(...displayed) + padding;
    const x = (tick) => left + (tick - start) / (end - start) * (right - left);
    const y = (quote) => bottom - (quote - low) / (high - low) * (bottom - top);
    function line(x1, y1, x2, y2, color, dash = []) {
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
    }
    function label(text, left, baseline, color) {
      ctx.fillStyle = color;
      ctx.fillText(text, left, baseline);
    }

    ctx.font = '11px ui-monospace, monospace';
    for (let index = 0; index <= 5; index++) {
      const quote = low + (high - low) * index / 5;
      line(left, y(quote), right, y(quote), '#37504b');
      label(price(quote), right + 6, y(quote) + 4, '#a7bdb5');
    }
    for (const fraction of (width < 450 ? [0, .5, 1] : [0, .25, .5, .75, 1])) {
      const tick = Math.round(start + (second - start) * fraction);
      line(x(tick), top, x(tick), bottom, '#37504b');
      label(timeText.format(tick * 1000), Math.max(2, x(tick) - 24), height - 10, '#a7bdb5');
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(left, top - 8, right - left, bottom - top + 8); ctx.clip();
    function trace(points, color, fill = false) {
      ctx.beginPath();
      points.forEach((value, index) => {
        if (index) ctx.lineTo(x(start + index), y(value));
        else ctx.moveTo(x(start), y(value));
      });
      if (fill) {
        ctx.lineTo(x(second), bottom); ctx.lineTo(left, bottom); ctx.closePath();
        const gradient = ctx.createLinearGradient(0, top, 0, bottom);
        gradient.addColorStop(0, '#9de1b54a'); gradient.addColorStop(1, '#9de1b500');
        ctx.fillStyle = gradient;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.7;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }
    if (candles) {
      for (let index = 0; index < series.length; index += candleSeconds) {
        const group = series.slice(index, index + candleSeconds);
        const open = group[0], close = group.at(-1);
        const center = x(start + index + (group.length - 1) / 2);
        const color = close >= open ? '#8dd8a8' : '#f29888';
        const body = Math.max(2, (x(start + candleSeconds) - x(start)) * .55);
        line(center, y(Math.max(...group)), center, y(Math.min(...group)), color);
        ctx.fillStyle = color;
        ctx.fillRect(center - body / 2, Math.min(y(open), y(close)), body, Math.max(2, Math.abs(y(open) - y(close))));
      }
    } else {
      trace(series, '', true);
      trace(series, '#9de1b5');
    }
    if (average) {
      trace(series.map((_, index) => {
        const group = series.slice(Math.max(0, index - 11), index + 1);
        return group.reduce((sum, quote) => sum + quote, 0) / group.length;
      }), '#f3d09a');
    }
    line(left, y(latest), right, y(latest), '#9de1b598', [3, 5]);
    for (const order of entries) {
      const color = order.direction === 'up' ? '#bde3bd' : '#f4a598';
      const entry = Math.floor(order.opened / 1000);
      const expiry = order.expires / 1000;
      line(Math.max(left, x(entry)), y(order.entry), x(Math.min(end, expiry)), y(order.entry), color, [4, 4]);
      if (entry >= start) {
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(x(entry), y(order.entry), 3.2, 0, Math.PI * 2); ctx.fill();
      }
      if (expiry <= end) {
        line(x(expiry), top, x(expiry), bottom, color, [2, 6]);
        if (width > 440) label('Срок', Math.min(right - 28, x(expiry) + 3), top + 10, color);
      }
    }
    ctx.restore();

    ctx.fillStyle = '#bde3bd';
    const currentY = Math.max(top, Math.min(bottom, y(latest)));
    ctx.fillRect(right + 1, currentY - 9, 61, 18);
    label(price(latest), right + 5, currentY + 4, '#19392f');
    if (pointer != null && pointer >= left && pointer <= x(second)) {
      const index = Math.min(series.length - 1, Math.max(0, Math.round((pointer - left) / (right - left) * (end - start))));
      const position = x(start + index);
      line(position, top, position, bottom, '#f4dab7', [4, 4]);
      const text = timeText.format((start + index) * 1000) + ' · ' + price(series[index]);
      const box = Math.min(right - 120, Math.max(left, position - 56));
      ctx.fillStyle = '#294438';
      ctx.fillRect(box, 3, 115, 19);
      label(text, box + 4, 16, '#fff0d6');
    }
  }

  function highlight(event) {
    pointer = event.clientX - canvas.getBoundingClientRect().left;
    draw();
  }
  canvas.addEventListener('pointermove', highlight);
  canvas.addEventListener('pointerdown', highlight);
  canvas.addEventListener('pointerleave', () => { pointer = undefined; draw(); });
  new ResizeObserver(draw).observe(canvas);
  return (next) => { view = next; draw(); };
}
