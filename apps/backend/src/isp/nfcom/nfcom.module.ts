import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { NfcomService } from './nfcom.service';
import { NfcomController } from './nfcom.controller';
import { NfcomGruposFiscaisService } from './nfcom-grupos-fiscais.service';
import { NfcomGruposFiscaisController } from './nfcom-grupos-fiscais.controller';
import { NfcomDanfeService } from './nfcom-danfe.service';
import { SharedPdfModule } from '../../shared/pdf/shared-pdf.module';

@Module({
  imports: [HttpModule, SharedPdfModule],
  controllers: [NfcomGruposFiscaisController, NfcomController],
  providers: [NfcomService, NfcomGruposFiscaisService, NfcomDanfeService],
  exports: [NfcomService, NfcomGruposFiscaisService],
})
export class NfcomModule {}
