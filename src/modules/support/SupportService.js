import { apiService } from "../../shared/services/api.service.js";
export class SupportService {
  constructor(api = apiService) { this.api = api; }
  create(payload) { return this.api.post("/support/tickets", payload); }
  lookup(ticketNumber, accessToken) { return this.api.post("/support/tickets/lookup", { ticketNumber, accessToken }); }
  reply(ticketNumber, accessToken, body) { return this.api.post("/support/tickets/reply", { ticketNumber, accessToken, body }); }
}
