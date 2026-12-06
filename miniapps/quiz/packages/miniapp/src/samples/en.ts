// The English sample quizzes ("Play a sample quiz"): drafts in the format an AI assistant writes (core
// draft/), read by `fromDraft` like any answer. Only well-known, stable facts; each question says why.
import type { Sample } from "./sample.ts";

/** "Around the world": capitals, landmarks, a Safe and three tiebreak questions. */
const AROUND_THE_WORLD: Sample = {
  id: "sample-en-world",
  language: "en",
  draft: {
    name: "Around the world",
    language: "en",
    rounds: [
      {
        type: "standard",
        name: "Countries and capitals",
        seconds: 30,
        points: 1,
        questions: [
          { q: "What is the capital of Australia?", a: "Canberra", explanation: "Not Sydney: Canberra was built as the capital, between Sydney and Melbourne." },
          { q: "Which is the largest country in the world by area?", options: ["Canada", "China", "Russia", "United States"], correct: 3, explanation: "Russia covers about 17 million km² — more than one-ninth of all the land on Earth." },
          { q: "Mount Everest stands on the border between Nepal and China.", a: true, explanation: "The border runs right over its summit." },
          { q: "In which country is the city of Marrakesh?", options: ["Egypt", "Morocco", "Tunisia", "Spain"], correct: 2, explanation: "Marrakesh lies at the foot of Morocco's Atlas Mountains." },
          { q: "Which is the largest ocean?", a: "The Pacific Ocean", explanation: "The Pacific is larger than all of the Earth's land put together." },
        ],
      },
      {
        type: "standard",
        name: "Famous places",
        seconds: 30,
        points: 1,
        questions: [
          { q: "In which city is the Colosseum?", a: "Rome", explanation: "The great amphitheatre of ancient Rome opened in AD 80." },
          { q: "Which country gave the Statue of Liberty to the United States?", options: ["United Kingdom", "Spain", "France", "Italy"], correct: 3, explanation: "It was a gift from the people of France, unveiled in New York in 1886." },
          { q: "The Great Wall of China can be seen from the Moon with the naked eye.", a: false, explanation: "It is long but far too narrow — astronauts say it cannot be seen from the Moon." },
          { q: "In which country is Machu Picchu?", options: ["Mexico", "Peru", "Chile", "Bolivia"], correct: 2, explanation: "The Inca citadel stands high in the Andes of southern Peru." },
          { q: "Which river flows through Cairo?", a: "The Nile", explanation: "The Nile runs north through Egypt and flows into the Mediterranean Sea." },
        ],
      },
      {
        type: "safe",
        name: "Crack the safe",
        bonus: 3,
        questions: [
          { q: "How many continents are there in the usual English count?", digit: 7, explanation: "Africa, Antarctica, Asia, Australia, Europe, North America and South America." },
          { q: "How many countries make up the United Kingdom?", digit: 4, explanation: "England, Scotland, Wales and Northern Ireland." },
          { q: "How many colours are on the flag of France?", digit: 3, explanation: "Blue, white and red — the Tricolour." },
          { q: "How many official languages does Switzerland have?", digit: 4, explanation: "German, French, Italian and Romansh." },
          { q: "How many stars are on the flag of China?", digit: 5, explanation: "One large and four small yellow stars on red." },
        ],
      },
    ],
    tiebreak: [
      { q: "In which year did people first walk on the Moon?", number: 1969, explanation: "Neil Armstrong and Buzz Aldrin landed with Apollo 11 in July 1969." },
      { q: "How many member states does the United Nations have?", number: 193, explanation: "South Sudan became the 193rd member in 2011." },
      { q: "In which year did the Titanic sink?", number: 1912, explanation: "It sank on its first voyage, in April 1912, after hitting an iceberg." },
    ],
  },
};

/** "Pop culture 2000s–today": screen, music and games, a Golden pyramid and three tiebreak questions. */
const POP_CULTURE: Sample = {
  id: "sample-en-pop",
  language: "en",
  draft: {
    name: "Pop culture 2000s–today",
    language: "en",
    rounds: [
      {
        type: "standard",
        name: "On screen",
        seconds: 30,
        points: 1,
        questions: [
          { q: "In which TV series does chemistry teacher Walter White start making drugs?", a: "Breaking Bad", explanation: "It ran from 2008 to 2013 and is set in Albuquerque, New Mexico." },
          { q: "From which country is the series “Squid Game” (2021)?", options: ["Japan", "South Korea", "China", "Thailand"], correct: 2, explanation: "The South Korean series became one of Netflix's most-watched shows ever." },
          { q: "The first Harry Potter film came out in 2001.", a: true, explanation: "“Harry Potter and the Philosopher's Stone” opened in November 2001." },
          { q: "Which family does Wednesday belong to in the 2022 series “Wednesday”?", options: ["The Munsters", "The Addams Family", "The Simpsons", "The Griffins"], correct: 2, explanation: "The Addams Family began as cartoons by Charles Addams in The New Yorker." },
          { q: "Which green ogre lives in a swamp with his friend Donkey, in a 2001 animated film?", a: "Shrek", explanation: "Shrek won the very first Oscar for Best Animated Feature." },
        ],
      },
      {
        type: "standard",
        name: "Music and games",
        seconds: 30,
        points: 1,
        questions: [
          { q: "Which South Korean singer had the 2012 hit “Gangnam Style”?", a: "Psy", explanation: "Its video was the first on YouTube to reach one billion views." },
          { q: "Which group sang “Dynamite” in 2020?", options: ["Blackpink", "EXO", "BTS", "Twice"], correct: 3, explanation: "It was BTS's first song sung entirely in English, and it reached No. 1 in the US." },
          { q: "Taylor Swift's album “1989” is named after the year she was born.", a: true, explanation: "She was born on 13 December 1989." },
          { q: "In which game do players mine blocks, build and hide from Creepers?", options: ["Fortnite", "Minecraft", "Roblox", "Tetris"], correct: 2, explanation: "Minecraft was fully released in 2011 and has sold over 300 million copies." },
          { q: "Which 2016 phone game sent millions of people outdoors to catch Pokémon?", a: "Pokémon Go", explanation: "It uses the phone's map and camera to place Pokémon in the real world." },
        ],
      },
      {
        type: "pyramid",
        name: "Golden pyramid",
        questions: [
          { q: "Name the snowman in Disney's “Frozen” (2013).", accepted: ["Olaf"], explanation: "Olaf loves warm hugs — and dreams of summer." },
          { q: "Name 2 of the four houses of Hogwarts.", accepted: ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"], explanation: "The Sorting Hat puts every new student in one of the four." },
          { q: "Name 3 of the six heroes of “The Avengers” (2012).", accepted: ["Iron Man", "Captain America", "Thor", "Hulk", "Black Widow", "Hawkeye"], explanation: "The six first fought together against Loki in New York." },
          { q: "Name 4 of the five members of One Direction.", accepted: ["Harry Styles", "Niall Horan", "Liam Payne", "Louis Tomlinson", "Zayn Malik"], explanation: "The band was put together on “The X Factor” in 2010." },
        ],
      },
    ],
    tiebreak: [
      { q: "In which year did the first iPhone go on sale?", number: 2007, explanation: "Steve Jobs showed it in January 2007; it went on sale that June." },
      { q: "In which year was YouTube founded?", number: 2005, explanation: "Its first video, “Me at the zoo”, was uploaded in April 2005." },
      { q: "How many films are there in the main Harry Potter series?", number: 8, explanation: "Seven books, eight films: the last book was made into two." },
    ],
  },
};

/** The English samples, in the order they are offered. */
export const SAMPLES_EN: readonly Sample[] = [AROUND_THE_WORLD, POP_CULTURE];
