import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from './db/prisma.service';
import { AuthGuard, TokenVerifier } from './auth/auth';
import { GameService } from './api/game.service';
import { AssetsService } from './api/assets.service';
import { SessionService } from './api/session.service';
import { ExperienceService } from './api/experience.service';
import { AtmosphereService } from './api/atmosphere.service';
import {
  CampaignController,
  CharacterController,
  HealthController,
  IdentityController,
  SceneController,
} from './api/controllers';
@Module({
  controllers: [
    HealthController,
    IdentityController,
    CampaignController,
    CharacterController,
    SceneController,
  ],
  providers: [
    PrismaService,
    GameService,
    AssetsService,
    SessionService,
    ExperienceService,
    AtmosphereService,
    TokenVerifier,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
