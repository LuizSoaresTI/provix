import { IsIn, IsInt, Max, Min } from 'class-validator';

export class SetWifiChannelDto {
  @IsIn(['2.4', '5'])
  band: '2.4' | '5';

  @IsInt()
  @Min(1)
  @Max(196)
  channel: number;
}
