// Primeiro import: registra os handlers de erro global antes de qualquer outro código rodar.
import "./fatalGuard";
import {
  Game,
  Utility,
  once
} from "skyrimPlatform";
import { SkympClient } from "./services/services/skympClient";

import * as sp from "skyrimPlatform";
import { VoiceRangeService } from "./services/services/Voicerangeservice";
import { ProfessionNativeService } from "./services/services/professionNativeService";
import { PoliticalMapService } from "./services/services/politicalMapService";
import { CharacterSheetService } from "./services/services/characterSheetService";
import { VoiceSpatialService } from "./services/services/Voicespatialservice";
import { AccessRevokedService } from "./services/services/Accessrevokedservice";
import { ServerDownService } from "./services/services/Serverdownservice";
import { VoipToggleService } from "./services/services/Voiptoggleservice";
import { BridgeService } from './services/services/BridgeService';
import { AetheriusUiService } from './services/services/aetheriusUiService';
import { UiSoundService } from './services/services/uiSoundService';
import { AdminToolsService } from './services/services/AdminToolsService';
import { StaffTagsService } from './services/services/staffTagsService';
import { MapMarkerService } from './services/services/mapMarkerService';
import { BlockPapyrusEventsService } from './services/services/blockPapyrusEventsService';
import { EnforceLimitationsService } from './services/services/enforceLimitationsService';
import { LoadGameService } from './services/services/loadGameService';
import { NpcObservationService } from './services/services/npcObservationService';
import { SendInputsService } from './services/services/sendInputsService';
import { SinglePlayerService } from './services/services/singlePlayerService';
import { SpApiInteractor } from './services/spApiInteractor';
import { TimeService } from "./services/services/timeService";
import { WeatherService } from "./services/services/weatherService";
import { EnemyLevelService } from "./services/services/enemyLevelService";
import { SpVersionCheckService } from "./services/services/spVersionCheckService";
import { ConsoleCommandsService } from "./services/services/consoleCommandsService";
import { LastInvService } from "./services/services/lastInvService";
import { BookReaderService } from "./services/services/bookReaderService";
import { ActivationService } from "./services/services/activationService";
import { CraftService } from "./services/services/craftService";
import { DropItemService } from "./services/services/dropItemService";
import { HitService } from "./services/services/hitService";
import { RagdollService } from "./services/services/ragdollService";
import { DeathService } from "./services/services/deathService";
import { ContainersService } from "./services/services/containersService";
import { NetworkingService } from "./services/services/networkingService";
import { GameplayGrantService } from './services/services/gameplayGrantService';
import { RemoteServer } from "./services/services/remoteServer";
import { SpSnippetService } from "./services/services/spSnippetService";
import { SobrenaturalService } from "./sobrenatural/sobrenaturalService";
import { SweetTaffyDynamicPerksService } from "./services/services/sweetTaffyDynamicPerksService";
import { SweetTaffySweetCantDropService } from "./services/services/sweetTaffySweetCantDropService";
import { SweetTaffyStaticPerksService } from "./services/services/sweetTaffyStaticPerksService";
import { DisableSkillAdvanceService } from "./services/services/disableSkillAdvanceService";
import { DisableFastTravelService } from "./services/services/disableFastTravelService";
import { DisableDifficultySelectionService } from "./services/services/disableDifficultySelectionService";
import { SweetTaffyPlayerCombatService } from "./services/services/sweetTaffyPlayerCombatService";
import { WorldCleanerService } from "./services/services/worldCleanerService";
import { WeaponRackService } from "./services/services/weaponRackService";
import { CellDiagnosticsService } from "./services/services/cellDiagnosticsService";
import { AetheriusHostService } from "./services/services/aetheriusHostService";
import { SecurityModulesService } from "./services/services/securityModulesService";
import { AetheriusDiagnosticsService } from "./services/services/aetheriusDiagnosticsService";
import { PublicDoorsService } from "./services/services/publicDoorsService";
import { SweetTaffySkillMenuService } from "./services/services/sweetTaffySkillMenuService";
import { LoadOrderVerificationService } from "./services/services/loadOrderVerificationService";
import { BrowserService } from "./services/services/browserService";
import { AuthService } from "./services/services/authService";
import { NetInfoService } from "./services/services/netInfoService";
import { AnimDebugService } from "./services/services/animDebugService";
import { TimersService } from "./services/services/timersService";
import { PlayerBowShotService } from "./services/services/playerBowShotService";
import { GamemodeEventSourceService } from "./services/services/gamemodeEventSourceService";
import { GamemodeUpdateService } from "./services/services/gamemodeUpdateService";
import { BlockedAnimationsService } from "./services/services/blockedAnimationsService";
import { WorldView } from "./view/worldView";
import { KeyboardEventsService } from "./services/services/keyboardEventsService";
import { MagicSyncService } from "./services/services/magicSyncService";
import { LordFlightService } from "./sobrenatural/lordFlight";
import { BoundWeaponService } from "./services/services/boundWeaponService";
import { HelmetBeardService } from "./services/services/helmetBeardService";
import { HelmetToggleService } from "./services/services/helmetToggleService";
import { ProfilingService } from "./services/services/profilingService";
import { SettingsService } from "./services/services/settingsService";
import { SweetCameraEnforcementService } from "./services/services/sweetCameraEnforcementService";
import { SweetTaffyNicknamesService } from "./services/services/sweetTaffyNicknamesService";
import { ServerJsVerificationService } from "./services/services/serverJsVerificationService";
import { SweetTaffyEvalService } from "./services/services/sweetTaffyEvalService";
import { bootSocialTents } from "./aetherius/socialTents";
import { publishKeybinds } from "./aetherius/keybinds";

// SkySocial 1.3 + SkyTents: plaquinhas nativas e ciclo de vida dos acampamentos. Roda no
// carregamento do bundle, como o prefixo que o patch original punha no skymp5-client.js.
bootSocialTents();
publishKeybinds();

once("update", () => {
  Utility.setINIBool("bAlwaysActive:General", true);
  Game.setGameSettingInt("iDeathDropWeaponChance", 0);
  Utility.setINIFloat("fAutoVanityModeDelay:Camera", 3600);
  // Aetherius: o jogo não guarda os tutoriais vistos entre sessões do servidor, então
  // o "Tutorial Menu" abria por cima do mapa em toda sessão.
  Utility.setINIBool("bShowTutorials:Interface", false);
});

const main = () => {
  try {
    const controller = SpApiInteractor.getControllerInstance();

    const listeners = [
      new VoiceRangeService(sp, controller),
      new VoiceSpatialService(sp, controller),
      new AccessRevokedService(sp, controller),
      new ServerDownService(sp, controller),
      new VoipToggleService(sp, controller),
      new BridgeService(sp, controller),
      new AetheriusUiService(sp, controller),
      new ProfessionNativeService(sp, controller),
      new CharacterSheetService(sp, controller),
      new PoliticalMapService(sp, controller),
      new UiSoundService(sp, controller),
      new AdminToolsService(sp, controller),
      new StaffTagsService(sp, controller),
      new MapMarkerService(sp, controller),
      new BrowserService(sp, controller),
      new AetheriusHostService(sp, controller),
      new BlockPapyrusEventsService(sp, controller),
      new LoadGameService(sp, controller),
      new SinglePlayerService(sp, controller),
      new EnforceLimitationsService(sp, controller),
      new SendInputsService(sp, controller),
      new NpcObservationService(sp, controller),
      new SkympClient(sp, controller),
      new TimeService(sp, controller),
      new WeatherService(sp, controller),
      new EnemyLevelService(sp, controller),
      new SpVersionCheckService(sp, controller),
      new ConsoleCommandsService(sp, controller),
      new LastInvService(sp, controller),
      new BookReaderService(sp, controller),
      new ActivationService(sp, controller),
      new CraftService(sp, controller),
      new DropItemService(sp, controller),
      new HitService(sp, controller),
      new RagdollService(sp, controller),
      new DeathService(sp, controller),
      new ContainersService(sp, controller),
      new NetworkingService(sp, controller),
      new GameplayGrantService(sp, controller),
      new RemoteServer(sp, controller),
      new SpSnippetService(sp, controller),
      new SobrenaturalService(sp, controller),
      new SettingsService(sp, controller),
      new SweetTaffyDynamicPerksService(sp, controller),
      new SweetTaffyStaticPerksService(sp, controller),
      new SweetTaffySweetCantDropService(sp, controller),
      new SweetTaffyPlayerCombatService(sp, controller),
      new SweetTaffySkillMenuService(sp, controller),
      new SweetCameraEnforcementService(sp, controller),
      new SweetTaffyEvalService(sp, controller),
      new DisableSkillAdvanceService(sp, controller),
      new DisableFastTravelService(sp, controller),
      new DisableDifficultySelectionService(sp, controller),
      new WorldCleanerService(sp, controller),
      new WeaponRackService(sp, controller),
      new CellDiagnosticsService(sp, controller),
      new SecurityModulesService(sp, controller),
      new AetheriusDiagnosticsService(sp, controller),
      new PublicDoorsService(sp, controller),
      new LoadOrderVerificationService(sp, controller),
      new AuthService(sp, controller),
      new NetInfoService(sp, controller),
      new AnimDebugService(sp, controller),
      new TimersService(sp, controller),
      new PlayerBowShotService(sp, controller),
      new GamemodeEventSourceService(sp, controller),
      new GamemodeUpdateService(sp, controller),
      new BlockedAnimationsService(sp, controller),
      new WorldView(sp, controller),
      new KeyboardEventsService(sp, controller),
      new MagicSyncService(sp, controller),
      new LordFlightService(sp, controller),
      new BoundWeaponService(sp, controller),
      new HelmetBeardService(sp, controller),
      new HelmetToggleService(sp, controller),
      new ProfilingService(sp, controller),
      new SweetTaffyNicknamesService(sp, controller),
      new ServerJsVerificationService(sp, controller)
    ];
    SpApiInteractor.setup(listeners);
  } catch (e) {
    // TODO: handle setup failure. will output to game console by default
    throw e;
  }
};

// [18.08.2023]
// I saw "attempt to call hooks.add while in hook context" error
// I'm not sure if it's a C++ bug in SkyrimPlatform or an artifact of webpack+hotreload
// But let's for now ensure that "main" executes inside tick context
once("tick", main);
