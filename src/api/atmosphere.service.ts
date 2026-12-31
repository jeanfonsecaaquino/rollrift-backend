import { Injectable } from '@nestjs/common';
import { GameService, json } from './game.service';
import * as Schemas from './schemas';
import type { Viewer } from '../domain/permissions';
import { fail } from '../common/errors';

@Injectable()
export class AtmosphereService {
  constructor(private readonly game: GameService) {}

  async update(campaignId: string, user: Viewer, raw: unknown) {
    await this.game.member(campaignId, user, true);
    const body = Schemas.atmosphereUpdate.parse(raw);

    for (const preset of Object.values(body.atmosphere.presets)) {
      if (!preset.musicAssetId) continue;

      const asset = await this.game.db.asset.findFirst({
        where: {
          id: preset.musicAssetId,
          campaignId,
          mime: { startsWith: 'audio/' },
        },
        select: { id: true },
      });
      if (!asset) {
        fail(400, 'VALIDATION_ERROR', 'Faixa de áudio inválida para esta mesa.');
      }
    }

    return this.game.db.campaign.update({
      where: { id: campaignId, revision: body.revision },
      data: {
        atmosphere: json(body.atmosphere),
        revision: { increment: 1 },
      },
    });
  }
}
