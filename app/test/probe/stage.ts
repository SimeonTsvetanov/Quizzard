// Entry of the stage probe page (app/test/probe/stage.html): the shell's tokens, base styles and fonts, the quiz
// mini-app's stage probe, and the e2e suite's own media files for the slides with a picture, a video or a sound.
import "../../src/styles/mascots-page.css";
import { mountStageProbe } from "@simeonts/quizzard-quiz-miniapp/stage-probe";
import audio from "../../../tests/e2e/fixtures/quiz-media/clip.mp3?url";
import video from "../../../tests/e2e/fixtures/quiz-media/clip.webm?url";
import wide from "../../../tests/e2e/fixtures/quiz-media/landscape.jpg?url";
import panorama from "../../../tests/e2e/fixtures/quiz-media/panorama.jpg?url";
import tall from "../../../tests/e2e/fixtures/quiz-media/tall.png?url";

const root = document.querySelector<HTMLElement>("[data-stage-probe]");
if (root !== null) mountStageProbe(root, { audio, video, wide, panorama, tall });
