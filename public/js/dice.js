// Moksha Patam: a CSS 3D ivory dice.
window.Dice = (() => {
  const root = document.getElementById('dice');
  const cube = document.createElement('div');
  cube.className = 'cube';
  const PIPS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const PLACE = {
    1: 'translateZ(35px)', 6: 'rotateY(180deg) translateZ(35px)', 3: 'rotateY(90deg) translateZ(35px)',
    4: 'rotateY(-90deg) translateZ(35px)', 2: 'rotateX(90deg) translateZ(35px)', 5: 'rotateX(-90deg) translateZ(35px)'
  };
  // cube rotation that brings face n to the front
  const SHOW = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
  for (let n = 1; n <= 6; n++) {
    const f = document.createElement('div');
    f.className = 'face f' + n;
    f.style.transform = PLACE[n];
    for (let cell = 1; cell <= 9; cell++) {
      if (PIPS[n].includes(cell)) {
        const i = document.createElement('i');
        i.style.gridArea = `${Math.ceil(cell / 3)} / ${((cell - 1) % 3) + 1}`;
        f.appendChild(i);
      }
    }
    cube.appendChild(f);
  }
  root.appendChild(cube);
  let spins = 0;
  const tilt = (x, y) => `rotateX(${x - 18}deg) rotateY(${y + 24}deg)`;

  function set(n) {
    const [x, y] = SHOW[n] || SHOW[1];
    cube.style.transition = 'none';
    cube.style.transform = tilt(x + spins * 360, y + spins * 360);
    void cube.offsetWidth;
    cube.style.transition = '';
  }
  function roll(n, ms) {
    spins += 2 + Math.floor(Math.random() * 2);
    const [x, y] = SHOW[n];
    root.classList.add('rolling');
    cube.style.transitionDuration = (ms || 900) + 'ms';
    cube.style.transform = tilt(x + spins * 360, y + spins * 360 + (Math.random() < 0.5 ? 360 : 0));
    return new Promise(res => setTimeout(() => { root.classList.remove('rolling'); res(); }, ms || 900));
  }
  set(1);
  return { roll, set };
})();
