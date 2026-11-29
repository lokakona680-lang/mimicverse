// Sound catalog. Schema is ready for 30k+ entries (later: load from DB/JSON import).
// `audio` is a reference: "synth:<id>" = generated in-browser with Web Audio (starter pack).
// Future refs: "file:/audio/<id>.mp3" or CDN URLs. Answers are NEVER sent to clients before reveal.
const S = (id, category, language, difficulty, answer, alts, duration) => ({
  id, category, language, difficulty, audio: `synth:${id}`, answer, alts, duration,
});
export const SOUNDS = [
  S('s01', 'Animals', 'universal', 1, 'Cat', ['kitten', 'meow'], 0.8),
  S('s02', 'Animals', 'universal', 1, 'Dog', ['puppy', 'bark'], 0.5),
  S('s03', 'Animals', 'universal', 1, 'Cow', ['moo'], 1.3),
  S('s04', 'Animals', 'universal', 2, 'Bird', ['tweet', 'chirp'], 0.7),
  S('s05', 'Animals', 'universal', 2, 'Duck', ['quack'], 0.6),
  S('s06', 'Robot voices', 'universal', 1, 'Robot', ['android', 'bot'], 0.8),
  S('s07', 'Monster voices', 'universal', 2, 'Monster', ['growl', 'beast'], 1.5),
  S('s08', 'Monster voices', 'universal', 2, 'Ghost', ['spirit', 'woo'], 1.6),
  S('s09', 'Laughing', 'universal', 1, 'Laughing', ['laugh', 'haha'], 1.0),
  S('s10', 'Crying', 'universal', 2, 'Crying baby', ['cry', 'baby'], 1.2),
  S('s11', 'Screaming', 'universal', 2, 'Scream', ['screaming', 'yell'], 1.0),
  S('s12', 'Gaming sounds', 'universal', 1, 'Coin pickup', ['coin', 'mario'], 0.6),
  S('s13', 'Gaming sounds', 'universal', 2, 'Explosion', ['boom', 'bomb'], 1.3),
  S('s14', 'Everyday sounds', 'universal', 2, 'Police siren', ['siren'], 1.8),
  S('s15', 'Everyday sounds', 'universal', 3, 'Door knock', ['knock', 'knocking'], 0.6),
  S('s16', 'Everyday sounds', 'universal', 3, 'Phone ringing', ['phone', 'ring'], 1.5),
];
