// L'arène : les records du joueur, ceux des IA, et le score général.
import aiRecords from '../shared/records.json' with { type: 'json' };
import { bestOf } from '../shared/store.ts';

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;

const WORDS = ['', 'une IA', 'deux IA', 'trois IA', 'quatre IA', 'cinq IA'];

function show() {
  const games = Object.entries(aiRecords);
  const won = games.filter(([game, ai]) => {
    const best = bestOf(game);
    const card = $(`[data-game=${game}]`);
    // KORONA se joue contre l'IA : on la bat en gagnant le dernier niveau, pas en dépassant un record.
    const beaten = game === 'korona' ? best >= ai : best > ai;
    card.querySelector('.you')!.textContent = String(best);
    card.querySelector('.ai')!.textContent = String(ai);
    card.classList.toggle('won', beaten);
    return beaten;
  }).length;
  $('#human').textContent = String(won);
  $('#machine').textContent = String(games.length - won);
  $('#verdict').textContent =
    won === 0 ? 'L’IA gagne partout. À toi de jouer.'
    : won === games.length ? 'Tu as battu toutes les IA !'
    : won * 2 === games.length ? 'Trois partout. Qui prendra l’avantage ?'
    : `Tu as battu ${WORDS[won]}. ${won * 2 > games.length ? 'Tu mènes !' : 'Continue !'}`;
}
show();
addEventListener('pageshow', show); // retour en arrière depuis un jeu
