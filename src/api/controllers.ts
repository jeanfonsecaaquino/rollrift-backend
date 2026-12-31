import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags, ApiBody } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import { z } from 'zod';
import { PrismaService } from '../db/prisma.service';
import { Public } from '../auth/auth';
import { GameService, json } from './game.service';
import { AssetsService } from './assets.service';
import { SessionService } from './session.service';
import { ExperienceService } from './experience.service';
import { AtmosphereService } from './atmosphere.service';
import { BodySchema } from './openapi';
import * as S from './schemas';
const U = new ParseUUIDPipe();
const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  cursor: S.uuid.optional(),
});
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get('live') live() {
    return { status: 'ok' };
  }
  @Public() @Get('ready') async ready() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: 'ready' };
  }
}
@ApiTags('Identity / systems')
@ApiBearerAuth()
@Controller()
export class IdentityController {
  constructor(private db: PrismaService) {}
  @Get('me') me(@Req() r: any) {
    return { ...r.user, canCreateCampaign: r.user.realmRoles.includes('gm') };
  }
  @Get('systems') async systems() {
    return { items: await this.db.systemRelease.findMany() };
  }
  @Get('preferences') async preferences(@Req() r: any) {
    return (
      (await this.db.preference.findUnique({ where: { userId: r.user.id } })) || {
        data: {
          theme: 'dark',
          accent: '#a996ff',
          motion: true,
          compact: false,
          leftCollapsed: false,
          chatCollapsed: false,
          immersive: false,
          layout: 'balanced',
        },
        revision: 0,
      }
    );
  }
  @Put('preferences') @BodySchema(S.preference) preferencesUpdate(
    @Req() r: any,
    @Body() body: unknown,
  ) {
    const data = json(S.preference.parse(body));
    return this.db.preference.upsert({
      where: { userId: r.user.id },
      create: { userId: r.user.id, data },
      update: { data, revision: { increment: 1 } },
    });
  }
}
@ApiTags('Campaigns / snapshots')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignController {
  constructor(
    private game: GameService,
    private sessionsService: SessionService,
    private atmosphereService: AtmosphereService,
  ) {}
  @Get() list(@Req() r: any) {
    return this.game.campaigns(r.user);
  }
  @Post() @BodySchema(S.campaignCreate) create(@Req() r: any, @Body() b: unknown) {
    return this.game.createCampaign(r.user, b);
  }
  @Get(':id') get(@Param('id', U) id: string, @Req() r: any) {
    return this.game.getCampaign(id, r.user);
  }
  @Get(':id/snapshot') snapshot(@Param('id', U) id: string, @Req() r: any) {
    return this.game.snapshot(id, r.user);
  }
  @Get(':id/members') members(@Param('id', U) id: string, @Req() r: any) {
    return this.game.members(id, r.user);
  }
  @Put(':id/members/:userId')
  @BodySchema(z.object({ role: z.enum(['GM', 'PLAYER']) }).strict())
  setMember(
    @Param('id', U) id: string,
    @Param('userId', U) target: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.setMember(
      id,
      target,
      z
        .object({ role: z.enum(['GM', 'PLAYER']) })
        .strict()
        .parse(b).role,
      r.user,
    );
  }
  @Get(':id/config') config(@Param('id', U) id: string, @Req() r: any) {
    return this.game.config(id, r.user);
  }
  @Put(':id/config') @BodySchema(S.configUpdate) configUpdate(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.updateConfig(id, r.user, b);
  }
  @Patch(':id/atmosphere') @BodySchema(S.atmosphereUpdate) atmosphere(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.atmosphereService.update(id, r.user, b);
  }
  @Get(':id/sessions') sessions(@Param('id', U) id: string, @Req() r: any) {
    return this.sessionsService.list(id, r.user);
  }
  @Post(':id/sessions') @BodySchema(S.sessionStart) startSession(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.sessionsService.start(id, r.user, b);
  }
  @Post(':id/sessions/:sessionId/end') @BodySchema(S.sessionEnd) endSession(
    @Param('id', U) id: string,
    @Param('sessionId', U) sessionId: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.sessionsService.finish(id, sessionId, r.user, b);
  }
  @Get(':id/characters') characters(@Param('id', U) id: string, @Req() r: any) {
    return this.game.listCharacters(id, r.user);
  }
  @Post(':id/characters') @BodySchema(S.characterCreate) createCharacter(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.createCharacter(id, r.user, b);
  }
  @Post(':id/drafts') @BodySchema(S.draftCreate) createDraft(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.createDraft(id, r.user, b);
  }
  @Get(':id/macros') macros(@Param('id', U) id: string, @Req() r: any) {
    return this.game.macros(id, r.user);
  }
  @Post(':id/macros') @BodySchema(S.macroCreate) createMacro(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.createMacro(id, r.user, b);
  }
  @Get(':id/rolls') rolls(@Param('id', U) id: string, @Req() r: any, @Query() query: unknown) {
    const q = pagination.parse(query);
    return this.game.rolls(id, r.user, q.limit, q.cursor);
  }
  @Post(':id/rolls') @BodySchema(S.rollFree) roll(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.roll(id, r.user, b);
  }
  @Get(':id/messages') messages(
    @Param('id', U) id: string,
    @Req() r: any,
    @Query() query: unknown,
  ) {
    const q = pagination.parse(query);
    return this.game.messages(id, r.user, q.limit, q.cursor);
  }
  @Post(':id/messages') @BodySchema(S.messageCreate) message(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.addMessage(id, r.user, b);
  }
  @Get(':id/scenes') scenes(@Param('id', U) id: string, @Req() r: any) {
    return this.game.scenes(id, r.user);
  }
  @Post(':id/scenes') @BodySchema(S.sceneCreate) sceneCreate(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.createScene(id, r.user, b);
  }
  @Get(':id/handouts') handouts(@Param('id', U) id: string, @Req() r: any) {
    return this.game.handouts(id, r.user);
  }
  @Post(':id/handouts') @BodySchema(S.handoutCreate) handoutCreate(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.createHandout(id, r.user, b);
  }
  @Get(':id/catalog') catalog(@Param('id', U) id: string, @Req() r: any) {
    return this.game.catalog(id, r.user);
  }
  @Post(':id/imports/preview') @BodySchema(S.importRequest) preview(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.previewImport(id, r.user, b);
  }
}
@ApiTags('Characters / permissions / drafts')
@ApiBearerAuth()
@Controller()
export class CharacterController {
  constructor(
    private game: GameService,
    private experienceService: ExperienceService,
  ) {}
  @Get('characters/:id') get(@Param('id', U) id: string, @Req() r: any) {
    return this.game.getCharacter(id, r.user);
  }
  @Get('characters/:id/experience') experience(@Param('id', U) id: string, @Req() r: any) {
    return this.experienceService.history(id, r.user);
  }
  @Post('characters/:id/experience/spend') @BodySchema(S.experienceSpend) spendExperience(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.experienceService.spend(id, r.user, b);
  }
  @Patch('characters/:id') @BodySchema(S.characterPatch) patch(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.patchCharacter(id, r.user, b);
  }
  @Put('characters/:id/grants/:userId')
  @BodySchema(z.object({ access: z.enum(['NONE', 'READ', 'CONTROL']) }).strict())
  grant(
    @Param('id', U) id: string,
    @Param('userId', U) target: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.grant(
      id,
      target,
      z
        .object({ access: z.enum(['NONE', 'READ', 'CONTROL']) })
        .strict()
        .parse(b).access,
      r.user,
    );
  }
  @Post('characters/:id/entries') @BodySchema(S.entrySave) entryCreate(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.saveEntry(id, r.user, b);
  }
  @Put('characters/:id/entries/:entryId') @BodySchema(S.entrySave) entrySave(
    @Param('id', U) id: string,
    @Param('entryId') entryId: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.saveEntry(id, r.user, b, entryId);
  }
  @Delete('characters/:id/entries/:entryId') @BodySchema(S.entryDelete) entryDelete(
    @Param('id', U) id: string,
    @Param('entryId') entryId: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.deleteEntry(id, entryId, r.user, b);
  }
  @Post('characters/:id/entries/:entryId/roll') @BodySchema(S.entryRollRequest) entryRoll(
    @Param('id', U) id: string,
    @Param('entryId') entryId: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.rollEntry(id, entryId, r.user, b);
  }
  @Get('characters/:id/export') export(@Param('id', U) id: string, @Req() r: any) {
    return this.game.exportCharacter(id, r.user);
  }
  @Post('characters/:id/options')
  @BodySchema(z.object({ entryId: z.string(), revision: S.revision }))
  addOption(@Param('id', U) id: string, @Req() r: any, @Body() b: unknown) {
    return this.game.addOption(id, r.user, b);
  }
  @Get('drafts/:id') draft(@Param('id', U) id: string, @Req() r: any) {
    return this.game.draft(id, r.user);
  }
  @Patch('drafts/:id') @BodySchema(S.draftPatch) patchDraft(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.patchDraft(id, r.user, b);
  }
  @Post('drafts/:id/validate') validate(@Param('id', U) id: string, @Req() r: any) {
    return this.game.validateDraft(id, r.user);
  }
  @Post('drafts/:id/complete') @BodySchema(S.complete) complete(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.completeDraft(id, r.user, b);
  }
  @Post('imports/:id/commit') @BodySchema(z.object({ commandId: S.uuid }).strict()) commit(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.commitImport(id, r.user, b);
  }
  @Patch('macros/:id') @BodySchema(S.macroPatch) macroPatch(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.patchMacro(id, r.user, b);
  }
  @Delete('macros/:id') macroDelete(@Param('id', U) id: string, @Req() r: any) {
    return this.game.deleteMacro(id, r.user);
  }
  @Post('macros/:id/roll') @BodySchema(S.rollMacro) async roll(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    const macro = await this.game.db.macro.findUnique({ where: { id } });
    return this.game.roll(
      macro?.campaignId || '00000000-0000-0000-0000-000000000000',
      r.user,
      b,
      id,
    );
  }
}
@ApiTags('Scenes / assets / handouts')
@ApiBearerAuth()
@Controller()
export class SceneController {
  constructor(
    private game: GameService,
    private assets: AssetsService,
  ) {}
  @Patch('scenes/:id') @BodySchema(S.scenePatch) patch(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.updateScene(id, r.user, b);
  }
  @Post('scenes/:id/tokens') @BodySchema(S.tokenCreate) token(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.createToken(id, r.user, b);
  }
  @Patch('tokens/:id') @BodySchema(S.tokenPatch) move(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.moveToken(id, r.user, b);
  }
  @Delete('tokens/:id') remove(@Param('id', U) id: string, @Req() r: any) {
    return this.game.deleteToken(id, r.user);
  }
  @Patch('handouts/:id') @BodySchema(S.handoutPatch) handout(
    @Param('id', U) id: string,
    @Req() r: any,
    @Body() b: unknown,
  ) {
    return this.game.patchHandout(id, r.user, b);
  }
  @Post('campaigns/:id/assets')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024, files: 1 } }))
  upload(@Param('id', U) id: string, @Req() r: any, @UploadedFile() file: Express.Multer.File) {
    return this.assets.upload(id, r.user, file);
  }
  @Post('campaigns/:id/audio')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 32 * 1024 * 1024, files: 1 } }))
  audio(@Param('id', U) id: string, @Req() r: any, @UploadedFile() file: Express.Multer.File) {
    return this.assets.uploadAudio(id, r.user, file);
  }
  @Get('assets/:id/file')
  @ApiOperation({ summary: 'Imagem privada sanitizada (Bearer obrigatório)' })
  async file(@Param('id', U) id: string, @Req() r: any, @Res() res: any) {
    const asset = await this.assets.get(id, r.user);
    res.setHeader('Content-Type', asset.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    createReadStream(asset.path)
      .on('error', () => res.status(404).end())
      .pipe(res);
  }
}
