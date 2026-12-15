// Neighbours of the Atelier. Addresses fix the tenant, shop window, awning
// and skyline independently of the procedural colours of the rest of the city.
export const SHOPS = {
  '27,-36': {
    name: 'Atlas Books', trade: 'books', ink: '#293f6b', cloth: '#526b92', masonry: '#bb826a',
    door: -1, wings: [[-3.8, -2.7, 4.8, 6.7, 6], [1.65, -2.7, 5.9, 6.7, 4], [-3.8, 3.6, 4.8, 5.4, 3]]
  },
  '45,-36': {
    name: 'Corner Deli', trade: 'deli', ink: '#225248', cloth: '#367564', masonry: '#d8ba91',
    door: 0, wings: [[-3.25, -2.7, 5.9, 6.5, 6], [3.15, -2.7, 6.1, 6.5, 9], [-3.3, 3.6, 5.8, 4.8, 3]]
  },
  '45,-18': {
    name: 'Linden Café', trade: 'cafe', ink: '#86382b', cloth: '#c86240', masonry: '#ddc6ab',
    door: 1, wings: [[-2.95, -2.7, 6.5, 6.6, 5], [3.35, -2.7, 5.6, 6.6, 4]]
  }
};

// Hand lettering and small pictograms on enamel. The frontages remain scenery, with
// none of the green numbered labels or controls belonging to résumé landmarks.
export function paintFascia(g, shop) {
  g.fillStyle = shop.ink;
  g.fillRect(0, 0, 768, 128);
  g.strokeStyle = g.fillStyle = '#fff0cc';
  g.lineWidth = 3;
  g.strokeRect(8, 8, 752, 112);
  g.lineWidth = 6;
  g.lineJoin = g.lineCap = 'round';
  g.beginPath();
  if (shop.trade === 'books') {
    for (const dir of [-1, 1]) {
      g.moveTo(88, 46); g.quadraticCurveTo(88 + dir * 16, 33, 88 + dir * 38, 36);
      g.lineTo(88 + dir * 38, 86); g.quadraticCurveTo(88 + dir * 18, 83, 88, 95); g.closePath();
    }
  } else if (shop.trade === 'deli') {
    g.ellipse(86, 64, 46, 22, -0.5, 0, 2 * Math.PI);
    for (const x of [65, 82, 99]) {
      const y = 81 - (x - 37) * 0.55;
      g.moveTo(x, y); g.lineTo(x + 13, y + 9);
    }
  } else {
    g.moveTo(53, 55); g.lineTo(110, 55); g.quadraticCurveTo(108, 91, 82, 91);
    g.quadraticCurveTo(55, 91, 53, 55);
    g.moveTo(110, 59); g.bezierCurveTo(135, 47, 134, 83, 106, 79);
    g.moveTo(45, 98); g.lineTo(123, 98);
    for (const x of [76, 91]) { g.moveTo(x, 42); g.bezierCurveTo(x + 10, 30, x - 9, 31, x, 20); }
  }
  g.stroke();
  g.font = shop.trade === 'books' ? 'bold 81px Georgia, serif' : '700 82px "Host Grotesk", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(shop.trade === 'cafe' ? shop.name : shop.name.toUpperCase(), 442, 70, 562);
}
