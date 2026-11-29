import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';
import { ListBrandsHandler } from '../queries/list-brands.handler';
import { GetBrandHandler } from '../queries/get-brand.handler';
import { ListModelsHandler } from '../queries/list-models.handler';
import { GetModelHandler } from '../queries/get-model.handler';
import { ListVersionsHandler } from '../queries/list-versions.handler';
import { GetVersionHandler } from '../queries/get-version.handler';

/**
 * El catálogo (marcas/modelos/versiones) cambia sólo cuando un admin lo edita:
 * es el caso de uso ideal para caché HTTP.
 *
 * - `private`: los endpoints exigen JWT, así que sólo la caché del cliente
 *   (browser) debe guardarlos. Un CDN compartido no los almacena.
 * - `max-age=300`: 5 minutos sin ir a la red. Un alta de marca puede tardar
 *   hasta ese lapso en verse; es el precio de no pedir el catálogo en cada
 *   apertura del formulario de vehículo.
 * - `stale-while-revalidate=86400`: pasados los 5 minutos se sirve la copia
 *   local y se revalida en segundo plano, así el usuario nunca espera.
 * - ETag: lo genera Express por defecto sobre el JSON. Cuando la copia vence,
 *   el browser manda `If-None-Match` y la respuesta es un `304` sin cuerpo ni
 *   consulta a la base.
 */
const CATALOG_CACHE_CONTROL =
  'private, max-age=300, stale-while-revalidate=86400';

@Controller()
@UseGuards(JwtAuthGuard)
export class VehicleCatalogController {
  constructor(
    private readonly listBrandsHandler: ListBrandsHandler,
    private readonly getBrandHandler: GetBrandHandler,
    private readonly listModelsHandler: ListModelsHandler,
    private readonly getModelHandler: GetModelHandler,
    private readonly listVersionsHandler: ListVersionsHandler,
    private readonly getVersionHandler: GetVersionHandler,
  ) {}

  @Get('vehicle-brands')
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  async listBrands() {
    const brands = await this.listBrandsHandler.execute();
    return brands;
  }

  @Get('vehicle-brands/:id')
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  async getBrand(@Param('id') id: string) {
    return this.getBrandHandler.execute(id);
  }

  @Get('vehicle-models')
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  async listModels(@Query('brandId') brandId?: string) {
    const models = await this.listModelsHandler.execute(brandId);
    return models;
  }

  @Get('vehicle-models/:id')
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  async getModel(@Param('id') id: string) {
    return this.getModelHandler.execute(id);
  }

  @Get('vehicle-versions')
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  async listVersions(@Query('modelId') modelId?: string) {
    const versions = await this.listVersionsHandler.execute(modelId);
    return versions;
  }

  @Get('vehicle-versions/:id')
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  async getVersion(@Param('id') id: string) {
    return this.getVersionHandler.execute(id);
  }
}
