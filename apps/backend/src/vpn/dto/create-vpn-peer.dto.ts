import { IsIn, IsOptional } from 'class-validator';

export class CreateVpnPeerDto {
  @IsOptional()
  @IsIn(['6', '7'])
  routerosVersion?: '6' | '7';
}
