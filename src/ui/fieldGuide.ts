import { QUIRKS } from '../game/traits';

export function openFieldGuide(): void {
  if (document.querySelector('.field-guide')) return;
  const root = document.createElement('div');
  root.className = 'field-guide';
  root.innerHTML = `
    <section class="guide-panel">
      <div class="io-head"><div><span class="eyebrow">NOTES FOR THE TRAIL</span><h2>Field guide</h2></div><button class="guide-close" aria-label="Close field guide">✕</button></div>
      <p class="io-body">A little knowledge goes a long way in the Vale.</p>
      <div class="guide-grid">
        <section><span class="eyebrow">01 / FIND YOUR FEET</span><h3>Explore Sprout Hollow</h3><p><kbd>WASD</kbd> or arrow keys to move. <kbd>E</kbd> or Space to talk or enter a building. On a phone, hold the direction buttons and tap the nearby action prompt.</p><p><kbd>C</kbd> opens your Dreambook. <kbd>H</kbd> opens this guide. <kbd>Esc</kbd> closes most panels.</p></section>
        <section><span class="eyebrow">02 / READ THE SKY</span><h3>Dawn, Dusk and Deep</h3><div class="element-triangle"><span>Dawn → Dusk</span><span>Dusk → Deep</span><span>Deep → Dawn</span></div><p>The arrow points to the type it beats. Favorable attacks deal more damage; the reverse matchup deals less. Hum moves are neutral.</p><p>The sky over the Vale turns every three minutes: Dawn, then Dusk, then the Deep night. Moves of the current sky's type hit 25% harder. The badge at the top of each battle shows the sky and how long it lasts.</p></section>
        <section><span class="eyebrow">03 / BEFRIEND</span><h3>Hum with the dreamlings</h3><p>Walk through tall grass to meet wild dreamlings. Tire one out, then press <strong>Befriend</strong> and ring a chime. The dreamling hums a short tune: tap Space, Enter or the Hum button as each ring closes on it. The cleaner your hum and the more tired the dreamling, the likelier it joins you. A Star Chime gives you looser timing. Your party holds six. Calming or befriending a dreamling earns XP; awake benched partners share some of it. Some species evolve as they level up.</p><p>Choose <strong>Lead</strong> beside a healthy partner in your party to put them first for the next battle. Prepare before a no-switch trial. Your party shows each partner's element, quirk and XP progress.</p><p>Use Dewdrops during battles. The green healing pad or resting at home restores your team. Leave and reenter the pad if you need another heal.</p></section>
        <section><span class="eyebrow">04 / MAKE YOUR WAY</span><h3>Three shrines, one dreamer</h3><p>The Keepers of the Dawn, Dusk and Deep shrines, Pyra, Fern and Marlow, have watched their dreamlings turn to Nightmares. Calm each Keeper's Nightmares to earn that shrine's crest. All three crests open the way to Sol, the Waking Dreamer. Each shrine may restrict items or switching.</p><p>The HUD tracks your next milestone. You can keep exploring after the dream settles.</p><details><summary>What does my partner's quirk do?</summary>${Object.values(QUIRKS).filter((quirk) => quirk.id !== 'none').map((quirk) => `<p><strong>${quirk.name}:</strong> ${quirk.desc}</p>`).join('')}</details></section>
        <section><span class="eyebrow">05 / AROUND TOWN</span><h3>A place for every possibility</h3><p><strong>Home:</strong> west of your starting point; rest and save.<br><strong>Trading Post:</strong> southwest; spend Motes on chimes, Dewdrops and Waking Bells.<br><strong>Dream Lab:</strong> northeast; summon a new dreamling or blend two.</p><p>Summoning costs 60 Motes; blending costs 80. Motes are spent when generation starts, even if you close it or discard the result. Failed generation refunds Motes. Fusion consumes both parents when you keep the hybrid.</p></section>
        <section><span class="eyebrow">06 / COME BACK ANYTIME</span><h3>Your adventure stays here</h3><p>Progress saves automatically in this browser, including your team, items, position, and crests. It does not sync between devices. Clearing browser data can remove your save.</p><p><strong>New game erases saved progress</strong> after confirmation. Closing a panel does not start a new game.</p></section>
      </div>
      <button class="io-btn io-primary guide-return">Back to the Vale</button>
    </section>`;
  const close = (): void => { root.remove(); window.removeEventListener('keydown', onKey); };
  const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') close(); };
  root.querySelector('.guide-close')!.addEventListener('click', close);
  root.querySelector('.guide-return')!.addEventListener('click', close);
  root.addEventListener('click', (event: MouseEvent): void => { if (event.target === root) close(); });
  document.body.appendChild(root);
  window.addEventListener('keydown', onKey);
}
