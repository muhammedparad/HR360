import { Body, Controller, Get, Post } from "@nestjs/common";
import { CpStoreService } from "./cp-store.service";

@Controller("clients")
export class ClientsController {
  constructor(private readonly store: CpStoreService) {}

  @Get()
  listClients() {
    return { clients: this.store.clients };
  }

  @Post()
  createClient(
    @Body()
    body: {
      companyCode: string;
      companyName: string;
      primaryContactName: string;
      primaryContactEmail: string;
      country?: string;
    }
  ) {
    const client = this.store.createClient(body);
    return { client };
  }
}
