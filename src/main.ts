import "./style.css";

import { Application } from "pixi.js";

import { GameScene } from "./game/GameScene";

const appRoot = document.querySelector<HTMLDivElement>("#app");

if (!appRoot) {
  throw new Error("Missing #app root element.");
}

appRoot.innerHTML = "";

const app = new Application();
await app.init({
  resizeTo: window,
  antialias: true,
  backgroundColor: 0x090f18,
  autoStart: false,
});

appRoot.appendChild(app.canvas);

const scene = new GameScene(app, appRoot);
scene.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    scene.destroy();
    app.destroy();
  });
}
