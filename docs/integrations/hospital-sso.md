# Nemocniční přihlášení do OperatingRoom

Pro pilot s Penta Hospitals CZ začněte registrací v nemocničním Microsoft Entra ID. Pokud jsou účty z místního Active Directory synchronizované do Entra ID, zaměstnanci se mohou přihlašovat těmito účty. Nemocnice s vlastním Active Directory Federation Services (AD FS) může použít jeho rozhraní OpenID Connect (OIDC). Integrace používá OIDC s oběma poskytovateli. Přímé připojení k LDAP nebo integrace SAML 2.0 by vyžadovaly samostatné rozhraní. [Synchronizace účtů s Entra ID](https://learn.microsoft.com/en-us/entra/identity/devices/device-sso-to-on-premises-resources) · [Přihlašovací postupy AD FS](https://learn.microsoft.com/en-us/windows-server/identity/ad-fs/overview/ad-fs-openid-connect-oauth-flows-scenarios)

## Registrace aplikace

Nejdřív se dohodněte na pilotním zařízení, odpovědném správci identity a jedné kanonické adrese OperatingRoom s HTTPS. Pro každé zařízení nastavte jednoho poskytovatele. V obou případech zaregistrujte dvě přesné návratové adresy důvěrné webové aplikace. Adresy zkopírujte ze sekce **Nastavení → Přihlášení a přístup → Přihlášení účtem nemocnice**. Následující příklad používá fiktivní doménu.

- Web `https://operatingroom.example/api/auth/hospital-sso/callback`
- Mobilní aplikace `https://operatingroom.example/api/auth/hospital-sso/native/callback`

Mobilní aplikace otevře přihlášení v systémovém prohlížeči. Po návratu od poskytovatele přesměruje server do aplikace přes `com.operatingroom.app://auth/callback`. Přes tuto adresu se předává pouze jednorázový autorizační kód a hodnota `state`. Obě webové návratové adresy používají stejnou registraci a výměnu kódu za token provádí server. [OAuth pro mobilní aplikace](https://www.rfc-editor.org/rfc/rfc8252.html)

Pro pilot v odděleném prostředí vytvořte mobilní sestavení s `VITE_API_BASE_URL` nastavenou na stejnou kanonickou adresu. Pro iOS i Android použijte sestavení obsahující podporu nemocničního přihlášení.

### Microsoft Entra ID

1. V **App registrations → New registration** vytvořte registraci **OperatingRoom** a vyberte **Accounts in this organizational directory only**. Poznamenejte si **Directory (tenant) ID** a **Application (client) ID**.
2. V **Authentication → Add a platform → Web** přidejte obě adresy. Použijte autorizační kód s PKCE a ponechte vypnuté volby **Implicit grant and hybrid flows**.
3. V **Certificates & secrets → Client secrets** vytvořte tajný klíč. Jeho **Value** předejte bezpečným kanálem superadministrátorovi OperatingRoom, který nastavuje připojení.
4. V **Enterprise applications → Properties** nastavte **Assignment required** na **Yes** a v **Users and groups** přiřaďte pilotní uživatele či skupiny. Pro přihlášení udělte potřebný souhlas správce k rozsahům `openid` a `profile` a uplatněte nemocniční pravidla vícefaktorového ověření. [Registrace aplikace](https://learn.microsoft.com/en-us/graph/auth-register-app-v2) · [Omezení přístupu a souhlas správce](https://learn.microsoft.com/en-us/entra/identity-platform/howto-restrict-your-app-to-a-set-of-users)
5. Z pilotního adresáře předejte **Object ID** každého schváleného účtu. OperatingRoom používá identifikátor `oid` v podepsaném ID tokenu spolu s očekávaným identifikátorem adresáře `tid`. [Identifikátory účtu v ID tokenu](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference)

### Místní Active Directory přes AD FS

1. Použijte AD FS na **Windows Server 2019 nebo novějším** s podporou autorizačního kódu a PKCE S256. Vytvořte **Application Group** a v ní důvěrnou **Server application**. Zaregistrujte obě HTTPS adresy a vygenerujte klientský tajný klíč. [Registrace serverové aplikace v AD FS](https://learn.microsoft.com/en-us/powershell/module/adfs/add-adfsserverapplication) · [Podpora PKCE](https://learn.microsoft.com/en-us/windows-server/identity/ad-fs/overview/ad-fs-openid-connect-oauth-flows-scenarios)
2. Předejte přesnou hodnotu `issuer` z metadat OIDC, typicky `https://fs.nemocnice.example/adfs`. Server OperatingRoom musí mít schválený síťový přístup k metadatům, koncovému bodu pro výměnu kódu a veřejným podpisovým klíčům (JWKS). Prohlížeče uživatelů musí dosáhnout na přihlašovací stránku AD FS. Na všech adresách používejte ověřitelné TLS certifikáty. [Umístění metadat AD FS](https://learn.microsoft.com/en-us/azure/active-directory-b2c/active-directory-b2c-custom-setup-adfs2016-idp)
3. Ověřte vydání podepsaného ID tokenu se stabilním `sub` pro tuto registraci a dohodněte s IT předání hodnot `sub` pro pilotní uživatele. Pokud nemocnice vyžaduje vícefaktorové ověření, prověřte jeho uplatnění v globální zásadě AD FS pro pilotní účty. [Zásady ověřování v AD FS](https://learn.microsoft.com/en-us/windows-server/identity/ad-fs/operations/configure-authentication-policies)

## Příprava serveru

Před prvním použitím správy v aplikaci aplikujte databázovou migraci, která přidává tabulku `hospital_sso_settings`. V zabezpečeném nastavení serveru vyplňte následující proměnné.

| Proměnná | Hodnota |
| --- | --- |
| `HOSPITAL_SSO_ORIGIN` | Kanonická HTTPS adresa aplikace bez cesty a parametrů. Musí odpovídat oběma registrovaným adresám. |
| `SESSION_SECRET` | Stávající serverový klíč pro podepisování relací. U starší konfigurace bez samostatného klíče SSO musí mít alespoň 32 znaků. |
| `HOSPITAL_SSO_CONFIG_KEY` | Samostatný šifrovací klíč pro uložené klientské tajné klíče a probíhající ověřovací pokusy SSO, 32 náhodných bajtů ve formátu 64 hexadecimálních znaků. Vygenerujte jej například pomocí `openssl rand -hex 32` a bezpečně jej zálohujte. |
| `HOSPITAL_SSO_ADFS_ORIGINS` | Pro AD FS uveďte schválené HTTPS adresy serverů oddělené čárkami, například `https://fs.nemocnice.example,https://fs.dalsi-nemocnice.example`. V panelu se pak zadává úplný vydavatel včetně cesty `/adfs`. |

Pro obnovu nastavení použijte serverovou zálohu tabulky `hospital_sso_settings` a odpovídající šifrovací klíč uložený odděleně.

## Nastavení v aplikaci

1. Přihlaste se jako superadministrátor, vyberte nemocnici a otevřete **Nastavení → Přihlášení a přístup**. V sekci **Přihlášení účtem nemocnice** vyberte poskytovatele.
2. Pro **Microsoft Entra ID** zadejte identifikátor adresáře (*Directory (tenant) ID*) a identifikátor aplikace (*Application (client) ID*). Pro **AD FS** zadejte úplnou adresu vydavatele (*issuer*) a klientské ID registrované serverové aplikace.
3. Zadejte klientský tajný klíč a uložte nastavení. Server jej zašifruje pro vybranou nemocnici a registraci. Při další úpravě se pole zobrazí prázdné. Pro stejnou registraci lze ponechat uložený klíč. Při změně registrace zadejte její klíč.
4. Každý schválený nemocniční účet přiřaďte k aktivnímu jmennému účtu OperatingRoom s členstvím ve vybraném zařízení. Pro Entra ID použijte **Object ID**. Pro AD FS použijte stabilní hodnotu `sub` pro danou registraci. Oprávnění vycházejí z role přiřazené v OperatingRoom.
5. Ověřte spojení s poskytovatelem. Tato kontrola načte veřejná metadata OpenID Connect a podpisové klíče. Klientský tajný klíč, vícefaktorové ověření a přiřazení uživatele ověříte přihlášením pilotního účtu.
6. Zapněte přihlášení pro vybrané zařízení a konfiguraci uložte. Volba se zobrazí na přihlašovací stránce po výběru zařízení. Pokud je třeba pilot přerušit, přihlášení v panelu vypněte a uložte.

### Jmenné účty pro pilot

Správce databáze může nový jmenný účet a jeho členství založit jedním dotazem. V ukázce použijte existující ID pilotní nemocnice, pracovní e-mail, jméno a schválenou roli. Potom účet vyberte v panelu přiřazení. U účtu určeného výhradně pro nemocniční přihlášení ponechte heslo členství prázdné.

```sql
WITH new_user AS (
  INSERT INTO public.app_users (id, email, name, role, is_active)
  VALUES (gen_random_uuid(), 'pilot@example.invalid', 'Pilotní uživatel', 'cos', true)
  RETURNING id
)
INSERT INTO public.hospital_user_memberships (hospital_id, user_id)
SELECT 'pilot-entra', id::text FROM new_user
RETURNING user_id;
```

### Stávající konfigurace spravovaná na serveru

U zařízení, která už používají serverovou proměnnou `HOSPITAL_SSO_CONNECTIONS`, platí dosavadní konfigurace do prvního uložení v panelu. Jakmile nastavení v panelu uložíte, aplikace použije uloženou konfiguraci zařízení včetně případného vypnutí. Mapa `accounts` v serverové konfiguraci přiřazuje neměnný identifikátor zaměstnance k internímu UUID účtu v `app_users.id`.

Příklad `HOSPITAL_SSO_CONNECTIONS` pro dvě fiktivní nemocnice. Hodnoty `tenantId`, `clientId`, `clientSecret`, `issuer`, identifikátory uživatelů a `hospitalId` nahraďte údaji z pilotu. Uložte konfiguraci v zabezpečeném nastavení nasazení na serveru.

```json
[
  {
    "hospitalId": "pilot-entra",
    "provider": "entra",
    "tenantId": "10000000-0000-4000-8000-000000000001",
    "clientId": "10000000-0000-4000-8000-000000000002",
    "clientSecret": "ZASTUPNA_HODNOTA",
    "accounts": {
      "10000000-0000-4000-8000-000000000003": "10000000-0000-4000-8000-000000000004"
    }
  },
  {
    "hospitalId": "pilot-adfs",
    "provider": "adfs",
    "issuer": "https://fs.nemocnice.example/adfs",
    "clientId": "20000000-0000-4000-8000-000000000002",
    "clientSecret": "ZASTUPNA_HODNOTA",
    "accounts": {
      "fiktivni-stabilni-sub": "20000000-0000-4000-8000-000000000004"
    }
  }
]
```

## Ověření pilotu

Server ověřuje podpis a platnost ID tokenu, jeho vydavatele, určení pro konkrétní aplikaci a vazbu na zahájený pokus o přihlášení. Relace v OperatingRoom platí nejvýše hodinu. Při zablokování účtu u poskytovatele nebo vypnutí nemocničního přihlášení mohou už vydané relace platit do svého vypršení.

1. Ve vybraném zařízení přihlaste pilotní účet na webu, iOS a Androidu. Ověřte návrat do aplikace z prohlížeče i po spuštění aplikace na pozadí nebo po jejím zavření.
2. Ověřte, že se zobrazí správné zařízení, role a moduly. Zkuste účet bez přiřazení, s odebraným členstvím, neaktivní místní účet a volbu zařízení mimo jeho oprávnění. Přístup má být odmítnut.
3. Vyzkoušejte požadované vícefaktorové ověření, zrušení přihlášení, odhlášení a nové přihlášení po vypršení relace. Na sdíleném zařízení ověřte, jak nemocniční poskytovatel řeší přepnutí účtu.
4. Zablokujte testovací účet u poskytovatele a ověřte odmítnutí nového přihlášení. Naplánujte výměnu klientského tajného klíče před jeho vypršením a ověřte ji v testovacím prostředí.
