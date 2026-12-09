// The German sample quizzes ("Play a sample quiz", offered only when the app is in German: screens/samples.ts): drafts
// in the format an AI assistant writes (core draft/), read by `fromDraft` like any answer. Written for a German pub
// quiz (Kneipenquiz), not translated from the English or Bulgarian ones; only well-known, stable facts, each question
// says why. Voice and words: docs/languages/GLOSSARY-de.md. The drafts name no `language`: the draft reader learns
// German with the quiz languages (languages PLAN G-03); until then the sample's own `language` is the quiz's.
import type { Sample } from "./sample.ts";

/** "Quer durch Deutschland": general knowledge, geography, a Safe and three tiebreak questions. */
const ACROSS_GERMANY: Sample = {
  id: "sample-de-deutschland",
  language: "de",
  draft: {
    name: "Quer durch Deutschland",
    rounds: [
      {
        type: "standard",
        name: "Allgemeinwissen",
        seconds: 30,
        points: 1,
        questions: [
          { q: "Wie heißt die Hauptstadt von Bayern?", a: "München", explanation: "Mit rund 1,5 Millionen Einwohnern ist München nach Berlin und Hamburg die drittgrößte Stadt Deutschlands." },
          { q: "Wie viele Bundesländer hat Deutschland?", options: ["13", "14", "16", "18"], correct: 3, explanation: "Drei davon sind Stadtstaaten: Berlin, Hamburg und Bremen." },
          { q: "Der Kölner Dom ist höher als das Ulmer Münster.", a: false, explanation: "Das Ulmer Münster hat mit 161,5 Metern den höchsten Kirchturm der Welt; der Kölner Dom ist 157 Meter hoch." },
          { q: "Wer schrieb „Faust“?", options: ["Friedrich Schiller", "Johann Wolfgang von Goethe", "Heinrich Heine", "Thomas Mann"], correct: 2, explanation: "Goethe arbeitete fast sein ganzes Leben daran; der zweite Teil erschien erst nach seinem Tod im Jahr 1832." },
          { q: "Welches Gas macht etwa 78 Prozent der Luft aus?", a: "Stickstoff", explanation: "Sauerstoff kommt erst an zweiter Stelle, mit etwa 21 Prozent." },
        ],
      },
      {
        type: "standard",
        name: "Geografie",
        seconds: 30,
        points: 1,
        questions: [
          { q: "Welcher Fluss fließt durch Hamburg?", a: "Die Elbe", explanation: "Über die Elbe erreichen die Schiffe den Hamburger Hafen, gut 100 Kilometer von der Nordsee entfernt." },
          { q: "Welcher ist der höchste Berg Deutschlands?", options: ["Brocken", "Zugspitze", "Watzmann", "Feldberg"], correct: 2, explanation: "Die Zugspitze an der Grenze zu Österreich ist 2.962 Meter hoch." },
          { q: "Am Bodensee liegen Deutschland, Österreich und die Schweiz.", a: true, explanation: "Alle drei Länder haben ein Ufer am Bodensee." },
          { q: "In welchem Land liegt die Stadt Salzburg?", options: ["Deutschland", "Schweiz", "Österreich", "Italien"], correct: 3, explanation: "In Salzburg wurde 1756 Wolfgang Amadeus Mozart geboren." },
          { q: "Wie heißt die größte Insel Deutschlands?", a: "Rügen", explanation: "Rügen in der Ostsee ist rund 926 Quadratkilometer groß und für seine Kreidefelsen bekannt." },
        ],
      },
      {
        type: "safe",
        name: "Knack den Tresor",
        bonus: 3,
        questions: [
          { q: "Wie viele Länder grenzen an Deutschland?", digit: 9, explanation: "Dänemark, Polen, Tschechien, Österreich, die Schweiz, Frankreich, Luxemburg, Belgien und die Niederlande." },
          { q: "Wie viele Farben hat die deutsche Flagge?", digit: 3, explanation: "Schwarz, Rot und Gold." },
          { q: "Wie viele Ecken hat ein Würfel?", digit: 8, explanation: "Vier oben und vier unten." },
          { q: "Wie viele Ringe zeigt die olympische Flagge?", digit: 5, explanation: "Die fünf Ringe stehen für die fünf Erdteile." },
          { q: "Wie viele Saiten hat eine klassische Gitarre?", digit: 6, explanation: "Von tief nach hoch gestimmt auf E, A, D, G, H und E." },
        ],
      },
    ],
    tiebreak: [
      { q: "In welchem Jahr fiel die Berliner Mauer?", number: 1989, explanation: "Am Abend des 9. November 1989 öffneten sich in Berlin die Grenzübergänge." },
      { q: "In welchem Jahr kam der Euro in Deutschland als Bargeld in die Geldbörsen?", number: 2002, explanation: "Am 1. Januar 2002 löste das Euro-Bargeld die D-Mark ab." },
      { q: "Wie hoch ist der Berliner Fernsehturm in Metern?", number: 368, explanation: "Er ist das höchste Bauwerk Deutschlands und steht am Alexanderplatz." },
    ],
  },
};

/** "Musik, Film & Sport": screen, music, sport and food, a Golden pyramid and three tiebreak questions. */
const MUSIC_FILM_SPORT: Sample = {
  id: "sample-de-mix",
  language: "de",
  draft: {
    name: "Musik, Film & Sport",
    rounds: [
      {
        type: "standard",
        name: "Musik, Film & Serien",
        seconds: 30,
        points: 1,
        questions: [
          { q: "Wer sang 1983 „99 Luftballons“?", a: "Nena", explanation: "Die englische Fassung „99 Red Balloons“ wurde 1984 in Großbritannien ein Nummer-eins-Hit." },
          { q: "In welcher Stadt ermitteln im „Tatort“ Kommissar Thiel und Professor Boerne?", options: ["Köln", "Münster", "Kiel", "Dortmund"], correct: 2, explanation: "Das Duo aus Kommissar und Rechtsmediziner löst seit 2002 Fälle in Münster." },
          { q: "Ludwig van Beethoven wurde in Bonn geboren.", a: true, explanation: "Er kam 1770 in Bonn zur Welt und zog als junger Mann nach Wien." },
          { q: "In welchem Film von 2003 spielt ein Sohn seiner kranken Mutter vor, dass es die DDR noch gibt?", options: ["Das Leben der Anderen", "Good Bye, Lenin!", "Sonnenallee", "Lola rennt"], correct: 2, explanation: "Daniel Brühl spielt den Sohn, der die DDR in der Wohnung der Mutter weiterleben lässt." },
          { q: "Welche Berliner Band wurde mit „Du hast“ und „Sonne“ weltberühmt?", a: "Rammstein", explanation: "Rammstein wurde 1994 in Berlin gegründet und singt fast nur auf Deutsch." },
        ],
      },
      {
        type: "standard",
        name: "Sport, Essen & Trinken",
        seconds: 30,
        points: 1,
        questions: [
          { q: "Welches Land gewann die Fußball-Weltmeisterschaft 2014 in Brasilien?", a: "Deutschland", explanation: "Im Finale in Rio de Janeiro schoss Mario Götze in der Verlängerung das 1:0 gegen Argentinien." },
          { q: "Welcher Verein ist deutscher Rekordmeister im Fußball der Männer?", options: ["Borussia Dortmund", "FC Bayern München", "Hamburger SV", "1. FC Köln"], correct: 2, explanation: "Der FC Bayern München hat mehr als 30 Meistertitel, weit mehr als jeder andere Verein." },
          { q: "Nach dem Reinheitsgebot von 1516 durfte Bier nur aus Gerste, Hopfen und Wasser gebraut werden.", a: true, explanation: "Das bayerische Reinheitsgebot nennt nur diese drei Zutaten – die Hefe kannte man damals noch nicht." },
          { q: "Wie viele Spieler einer Mannschaft stehen beim Handball gleichzeitig auf dem Feld?", options: ["5", "6", "7", "8"], correct: 3, explanation: "Sechs Feldspieler und ein Torwart." },
          { q: "Aus welchem Bundesland kommt die Weißwurst?", a: "Bayern", explanation: "Traditionell isst man sie vor dem Mittagsläuten, mit süßem Senf und einer Brezel." },
        ],
      },
      {
        type: "pyramid",
        name: "Goldene Pyramide",
        questions: [
          { q: "Nenne die erste Bundeskanzlerin Deutschlands.", accepted: ["Angela Merkel"], explanation: "Angela Merkel regierte von 2005 bis 2021." },
          { q: "Nenne 2 der drei deutschen Stadtstaaten.", accepted: ["Berlin", "Hamburg", "Bremen"], explanation: "Sie sind Stadt und Bundesland zugleich." },
          { q: "Nenne 3 der vier Mitglieder der Fantastischen Vier.", accepted: ["Smudo", "Michi Beck", "Thomas D", "And.Ypsilon"], explanation: "Die Stuttgarter Band brachte 1992 mit „Die da!?!“ deutschen Hip-Hop in die Charts." },
          { q: "Nenne 4 Jahre, in denen die deutsche Nationalmannschaft der Männer Fußball-Weltmeister wurde.", accepted: ["1954", "1974", "1990", "2014"], explanation: "Dazu kommen drei Europameistertitel der Männer und acht der Frauen." },
        ],
      },
    ],
    tiebreak: [
      { q: "In welchem Jahr wurde in München das erste Oktoberfest gefeiert?", number: 1810, explanation: "Es feierte im Oktober 1810 die Hochzeit von Kronprinz Ludwig und Prinzessin Therese." },
      { q: "Wie viele Tore fielen im WM-Halbfinale 2014 zwischen Brasilien und Deutschland insgesamt?", number: 8, explanation: "Deutschland gewann in Belo Horizonte mit 7:1." },
      { q: "In welchem Jahr gewann Lena mit „Satellite“ den Eurovision Song Contest?", number: 2010, explanation: "In Oslo holte Lena Meyer-Landrut den zweiten Sieg für Deutschland, nach Nicole im Jahr 1982." },
    ],
  },
};

/** The German samples, in the order they are offered. */
export const SAMPLES_DE: readonly Sample[] = [ACROSS_GERMANY, MUSIC_FILM_SPORT];
