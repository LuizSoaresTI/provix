import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { NfcomService } from './nfcom.service';
import { NfcomController } from './nfcom.controller';
import { NfcomGruposFiscaisService } from './nfcom-grupos-fiscais.service';
import { NfcomGruposFiscaisController } from './nfcom-grupos-fiscais.controller';
import { NfcomDanfeService } from './nfcom-danfe.service';
import { PdfService } from '../contract-models/pdf.service';

@Module({
  imports: [HttpModule],
  controllers: [NfcomGruposFiscaisController, NfcomController],
  providers: [NfcomService, NfcomGruposFiscaisService, NfcomDanfeService, PdfService],
  exports: [NfcomService, NfcomGruposFiscaisService],
})
export class NfcomModule {}
