import '../../shared/game-shell.css';
import { startArcadeGame } from '../../shared/phaser-config';
import { ArcadeGameOverScene } from '../../shared/scenes';
import { HEIGHT, WIDTH } from './config';
import { BootScene } from './scenes/BootScene';
import { EditorScene } from './scenes/EditorScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';

void startArcadeGame({
  width: WIDTH,
  height: HEIGHT,
  scenes: [BootScene, MenuScene, GameScene, EditorScene, ArcadeGameOverScene],
});
