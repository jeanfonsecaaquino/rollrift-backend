import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir,writeFile,unlink } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { GameService,object } from './game.service';
import { Viewer,characterAccess } from '../domain/permissions';
import { fail } from '../common/errors';
@Injectable()
export class AssetsService{
 readonly directory=process.env.UPLOAD_DIR||'uploads';
 constructor(private readonly game:GameService){}
 async upload(campaignId:string,user:Viewer,file:Express.Multer.File){await this.game.member(campaignId,user);if(!file)fail(400,'VALIDATION_ERROR','Selecione uma imagem.');if(file.size>8*1024*1024)fail(413,'PAYLOAD_TOO_LARGE','Limite de 8 MB por imagem.');let image:Buffer,info:sharp.OutputInfo;try{const source=sharp(file.buffer,{limitInputPixels:24_000_000,animated:false});const metadata=await source.metadata();if(!['png','jpeg','webp'].includes(metadata.format||''))fail(400,'VALIDATION_ERROR','Use PNG, JPEG ou WebP.');const result=await source.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer({resolveWithObject:true});image=result.data;info=result.info;}catch{fail(400,'VALIDATION_ERROR','Imagem inválida, formato não permitido ou excesso de pixels.');}const key=randomUUID()+'.webp';await mkdir(this.directory,{recursive:true});await writeFile(join(this.directory,key),image);try{return await this.game.db.$transaction(async tx=>{await tx.$executeRaw`SELECT id FROM "Campaign" WHERE id=${campaignId}::uuid FOR UPDATE`;const total=await tx.asset.aggregate({where:{campaignId},_sum:{size:true}});if((total._sum.size||0)+image.length>100*1024*1024)fail(413,'PAYLOAD_TOO_LARGE','Quota de 100 MB da mesa atingida.');return tx.asset.create({data:{campaignId,ownerId:user.id,name:file.originalname.slice(0,100),key,mime:'image/webp',size:image.length,width:info.width,height:info.height}});});}catch(e){await unlink(join(this.directory,key)).catch(()=>{});throw e}}
 async get(id:string,user:Viewer){const asset=await this.game.db.asset.findUnique({where:{id}});if(!asset)fail(404,'NOT_FOUND','Imagem não encontrada.');const member=await this.game.member(asset.campaignId,user);let can=member.role==='GM'||asset.ownerId===user.id||asset.shared;if(!can){const characters=await this.game.db.character.findMany({where:{campaignId:asset.campaignId,portraitAssetId:id},include:{grants:true,tokens:true}});can=characters.some(c=>characterAccess(c,user.id,member.role)!=='NONE'||c.tokens.length>0);if(!can)can=!!await this.game.db.handout.findFirst({where:{campaignId:asset.campaignId,assetId:id,shared:true}});if(!can){const scenes=await this.game.db.scene.findMany({where:{campaignId:asset.campaignId}});can=scenes.some(s=>object(s.settings).backgroundAssetId===id||(s.objects as any[]).some(o=>o.assetId===id));}}if(!can)fail(404,'NOT_FOUND','Imagem não encontrada.');return {...asset,path:join(this.directory,asset.key)};}
}
