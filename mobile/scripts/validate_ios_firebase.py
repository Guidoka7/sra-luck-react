#!/usr/bin/env python3
"""Valida o cliente Firebase *iOS* antes de qualquer integração nativa.

Não imprime chaves, não usa rede e não cria arquivos derivados.
GoogleService-Info.plist contém IDs de cliente, mas não deve ser confundido
com credenciais APNs, conta de serviço ou signing Apple.
"""
from __future__ import annotations

import argparse
import plistlib
import sys
from pathlib import Path

EXPECTED_BUNDLE_ID = "br.com.sraluck.app"
EXPECTED_PROJECT_ID = "sra-luck"
EXPECTED_SENDER_ID = "855798939920"
EXPECTED_APP_ID_PREFIX = f"1:{EXPECTED_SENDER_ID}:ios:"

class FirebaseIOSConfigError(ValueError):
    pass

def validate_plist(path: Path) -> dict[str, str]:
    try:
        payload = path.read_bytes()
        data = plistlib.loads(payload)
    except (OSError, ValueError, plistlib.InvalidFileException, TypeError) as exc:
        raise FirebaseIOSConfigError("O arquivo iOS não é um plist válido ou não pôde ser lido.") from exc
    if not isinstance(data, dict):
        raise FirebaseIOSConfigError("O plist deve conter um dicionário de configuração.")

    required = ("BUNDLE_ID", "PROJECT_ID", "GCM_SENDER_ID", "GOOGLE_APP_ID", "API_KEY")
    for name in required:
        if not isinstance(data.get(name), str) or not data[name].strip():
            raise FirebaseIOSConfigError(f"Campo obrigatório ausente ou inválido: {name}")

    if data["BUNDLE_ID"] != EXPECTED_BUNDLE_ID:
        raise FirebaseIOSConfigError(
            f"BUNDLE_ID incompatível: esperado {EXPECTED_BUNDLE_ID}. "
            "Cadastre um novo app Apple no Firebase; não altere o plist manualmente."
        )
    if data["PROJECT_ID"] != EXPECTED_PROJECT_ID or data["GCM_SENDER_ID"] != EXPECTED_SENDER_ID:
        raise FirebaseIOSConfigError("O plist pertence a outro projeto Firebase/remetente.")
    if not data["GOOGLE_APP_ID"].startswith(EXPECTED_APP_ID_PREFIX):
        raise FirebaseIOSConfigError("GOOGLE_APP_ID não pertence ao app iOS do projeto selecionado.")
    if data.get("IS_GCM_ENABLED") is False:
        raise FirebaseIOSConfigError("FCM está explicitamente desativado nesta configuração iOS.")

    return {name: data[name] for name in required}

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("plist", type=Path)
    args = parser.parse_args()
    try:
        validated = validate_plist(args.plist)
    except FirebaseIOSConfigError as exc:
        print(f"CONFIGURAÇÃO iOS RECUSADA: {exc}", file=sys.stderr)
        return 2
    print(
        "Firebase iOS: arquivo validado para "
        f"{validated['BUNDLE_ID']} no projeto {validated['PROJECT_ID']}. "
        "Esta validação não habilita APNs nem notificações reais."
    )
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
