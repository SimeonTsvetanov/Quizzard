// What the player's main code and its heroes (src/heroes/, loaded apart) both need to know. The only
// module the two sides share (heroes PLAN §1.1); the heroes' API joins it with the seam (H-04).

/** The seven heroes a team can have, in catalogue order (the order new teams get them). */
export type HeroId = "wizard" | "banana-nerd" | "banana-grump" | "banana-goof" | "alien" | "duck" | "unicorn";
