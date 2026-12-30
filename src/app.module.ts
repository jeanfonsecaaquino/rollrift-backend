import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from './db/prisma.service';
import { AuthGuard,TokenVerifier } from './auth/auth';
import { GameService } from './api/game.service';
import { AssetsService } from './api/assets.service';
import { CampaignController,CharacterController,HealthController,IdentityController,SceneController } from './api/controllers';
@Module({controllers:[HealthController,IdentityController,CampaignController,CharacterController,SceneController],providers:[PrismaService,GameService,AssetsService,TokenVerifier,{provide:APP_GUARD,useClass:AuthGuard}]})
export class AppModule{}
