const { 
    Client, GatewayIntentBits, SlashCommandBuilder, REST, Routes, 
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, 
    PermissionsBitField, ModalBuilder, TextInputBuilder, TextInputStyle, 
    Events, MessageFlags 
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const config = require('./config.json');
const dbPath = path.join(__dirname, 'database.json');

const client = new Client({ 
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] 
});

const dbOku = () => {
    if (!fs.existsSync(dbPath)) fs.writeFileSync(dbPath, JSON.stringify({}));
    return JSON.parse(fs.readFileSync(dbPath, 'utf8') || '{}');
};
const dbYaz = (v) => fs.writeFileSync(dbPath, JSON.stringify(v, null, 4));

const logGonder = async (interaction, baslik, renk, alanlar) => {
    const logKanal = interaction.guild.channels.cache.get(config.LOG_KANAL_ID);
    if (!logKanal) return;

    const logEmbed = new EmbedBuilder()
        .setAuthor({ name: `${config.SUNUCU_ADI} | Denetim Kaydı`, iconURL: config.BOT_LOGO_URL })
        .setTitle(baslik)
        .setColor(renk)
        .setThumbnail(config.BOT_LOGO_URL)
        .addFields(alanlar)
        .setFooter({ text: `İşlemi Yapan: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL() })
        .setTimestamp();

    logKanal.send({ embeds: [logEmbed] });
};

const panelOlustur = (ekip, roleId, interactionUser) => {
    const embed = new EmbedBuilder()
        .setAuthor({ name: `${config.SUNUCU_ADI} | Ekip Yönetim Paneli`, iconURL: config.BOT_LOGO_URL })
        .setTitle(`✨ ${ekip.adi} Ekibi Yönetimi`)
        .setDescription(`Aşağıdaki butonları kullanarak üye ekleyebilir, çıkarabilir veya listeyi görebilirsiniz.`)
        .setColor(ekip.renk || 'Blurple')
        .setThumbnail(config.BOT_LOGO_URL)
        .addFields(
            { name: '👤 Ekip Patronu', value: `<@${ekip.patronId}>`, inline: true },
            { name: '🏷️ Ekip Türü', value: `\`${ekip.kat}\``, inline: true },
            { name: '📊 Üye Sayısı', value: `\`${ekip.uyeler.length}\``, inline: true }
        )
        .setImage(config.BOT_LOGO_URL)
        .setFooter({ text: `Developed by ! Atina`, iconURL: interactionUser.displayAvatarURL() });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ekle_${roleId}`).setLabel('Üye Ekle').setEmoji('➕').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`cikar_${roleId}`).setLabel('Üye Çıkar').setEmoji('➖').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`liste_${roleId}`).setLabel('Üye Listesi').setEmoji('📋').setStyle(ButtonStyle.Primary)
    );

    return { embeds: [embed], components: [row] };
};

const commands = [
    new SlashCommandBuilder().setName('ekipkur').setDescription('Yeni bir ekip kurar.')
        .addStringOption(o => o.setName('ekip_adi').setDescription('Ekip ismi').setRequired(true))
        .addStringOption(o => o.setName('kategori').setDescription('Tür').setRequired(true).addChoices({name:'Legal',value:'Legal'},{name:'İllegal',value:'İllegal'}))
        .addUserOption(o => o.setName('patron').setDescription('Lider').setRequired(true))
        .addStringOption(o => o.setName('renk').setDescription('Hex (Örn: #00ff00)').setRequired(true)),
    new SlashCommandBuilder().setName('ekipsil').setDescription('Ekibi siler.')
        .addRoleOption(o => o.setName('ekip_rolu').setDescription('Rolü seçin').setRequired(true)),
    new SlashCommandBuilder().setName('embedgonder').setDescription('Yönetim panelini gönderir ve izinleri yeniler.')
        .addStringOption(o => o.setName('ekip_adi').setDescription('Ekip ismini tam yazınız').setRequired(true))
];

const rest = new REST({ version: '10' }).setToken(config.TOKEN);
(async () => {
    try { 
        await rest.put(Routes.applicationCommands(config.CLIENT_ID), { body: commands }); 
        console.log('[!] Komutlar senkronize edildi.');
    } catch (e) { console.error(e); }
})();

client.once(Events.ClientReady, (c) => console.log(`[!] ${c.user.tag} Aktif | East Roleplay Hazır.`));

client.on(Events.InteractionCreate, async interaction => {
    const db = dbOku();

    if (interaction.isChatInputCommand()) {
        const hasPerm = interaction.member.roles.cache.has(config.YETKILI_ROL_ID) || interaction.member.permissions.has(PermissionsBitField.Flags.Administrator);
        if (!hasPerm) return interaction.reply({ content: '❌ Bu işlem için yetkiniz yetersiz.', flags: [MessageFlags.Ephemeral] });
        if (interaction.commandName === 'ekipkur') {
            await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
            const adi = interaction.options.getString('ekip_adi');
            const kat = interaction.options.getString('kategori');
            const patron = interaction.options.getUser('patron');
            const renk = interaction.options.getString('renk');

            try {
                const rol = await interaction.guild.roles.create({ name: adi, color: renk });
                const pMember = await interaction.guild.members.fetch(patron.id);
                await pMember.roles.add(rol);

                const catId = kat === 'Legal' ? config.LEGAL_KATEGORI_ID : config.ILLEGAL_KATEGORI_ID;
                const kanal = await interaction.guild.channels.create({
                    name: `📂-${adi.toLowerCase()}`,
                    parent: catId,
                    permissionOverwrites: [
                        { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
                        { id: rol.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] }
                    ]
                });

                db[rol.id] = { adi, kat, patronId: patron.id, kanalId: kanal.id, renk: renk, uyeler: [patron.id] };
                dbYaz(db);

                await kanal.send(panelOlustur(db[rol.id], rol.id, interaction.user));
                await interaction.editReply(`✅ **${adi}** ekibi kuruldu: <#${kanal.id}>`);

                await logGonder(interaction, '🆕 Yeni Ekip Oluşturuldu', '#2ecc71', [
                    { name: '📋 Ekip Adı', value: `\`${adi}\``, inline: true },
                    { name: '🎭 Kategori', value: `\`${kat}\``, inline: true },
                    { name: '👑 Patron', value: `<@${patron.id}> (\`${patron.id}\`)`, inline: false },
                    { name: '🆔 Rol ID', value: `\`${rol.id}\``, inline: true },
                    { name: '📁 Kanal', value: `<#${kanal.id}>`, inline: true }
                ]);
            } catch (e) { console.error(e); await interaction.editReply("❌ Hata: Kodları veya yetkileri kontrol edin."); }
        }

        if (interaction.commandName === 'embedgonder') {
            await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
            const ekipAdi = interaction.options.getString('ekip_adi');
            const roleId = Object.keys(db).find(id => db[id].adi.toLowerCase() === ekipAdi.toLowerCase());

            if (!roleId) return interaction.editReply("❌ Bu isimde bir ekip bulunamadı.");

            const ekip = db[roleId];
            const kanal = await interaction.guild.channels.fetch(ekip.kanalId).catch(() => null);
            if (!kanal) return interaction.editReply("❌ Ekip kanalı bulunamadı.");

            const catId = ekip.kat === 'Legal' ? config.LEGAL_KATEGORI_ID : config.ILLEGAL_KATEGORI_ID;
            await kanal.edit({
                parent: catId,
                permissionOverwrites: [
                    { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
                    { id: roleId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] }
                ]
            });

            await kanal.send(panelOlustur(ekip, roleId, interaction.user));
            await interaction.editReply(`✅ **${ekip.adi}** paneli <#${ekip.kanalId}> kanalına gönderildi ve izinler senkronize edildi.`);
            
            await logGonder(interaction, '📨 Panel Yeniden Gönderildi', '#f1c40f', [
                { name: '📋 Ekip', value: `\`${ekip.adi}\``, inline: true },
                { name: '📍 Kanal', value: `<#${ekip.kanalId}>`, inline: true }
            ]);
        }
        if (interaction.commandName === 'ekipsil') {
            await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
            const role = interaction.options.getRole('ekip_rolu');
            if (!db[role.id]) return interaction.editReply("❌ Bu rol bir ekibe tanımlı değil.");

            const ekip = db[role.id];
            try {
                const kanal = await interaction.guild.channels.fetch(ekip.kanalId).catch(() => null);
                if (kanal) await kanal.delete();
                await role.delete();
                
                await logGonder(interaction, '🗑️ Ekip Tamamen Silindi', '#e74c3c', [
                    { name: '📋 Silinen Ekip', value: `\`${ekip.adi}\``, inline: true },
                    { name: '👑 Eski Patron', value: `<@${ekip.patronId}>`, inline: true }
                ]);

                delete db[role.id];
                dbYaz(db);
                await interaction.editReply("🗑️ Ekip, kanal ve veritabanı kayıtları başarıyla temizlendi.");
            } catch (e) { await interaction.editReply("❌ Silme işlemi sırasında hata çıktı."); }
        }
    }

    if (interaction.isButton()) {
        const [islem, roleId] = interaction.customId.split('_');
        const ekip = db[roleId];
        if (!ekip) return interaction.reply({ content: '❌ Veri bulunamadı.', flags: [MessageFlags.Ephemeral] });

        if (islem === 'liste') {
            const list = ekip.uyeler.map(id => `<@${id}> | \`${id}\``).join('\n') || 'Üye yok.';
            return interaction.reply({ 
                embeds: [new EmbedBuilder().setTitle(`${ekip.adi} | Üye Listesi`).setDescription(list).setColor(ekip.renk || 'Random').setFooter({ text: `Toplam: ${ekip.uyeler.length} kişi` })], 
                flags: [MessageFlags.Ephemeral] 
            });
        }

        const can = interaction.user.id === ekip.patronId || interaction.member.roles.cache.has(config.YETKILI_ROL_ID);
        if (!can) return interaction.reply({ content: '❌ Sadece patron veya yetkili işlem yapabilir.', flags: [MessageFlags.Ephemeral] });

        const modal = new ModalBuilder().setCustomId(`modal_${islem}_${roleId}`).setTitle(`${ekip.adi} Yönetimi`);
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('uid').setLabel('Discord ID').setPlaceholder('123456789...').setStyle(TextInputStyle.Short).setRequired(true)));
        await interaction.showModal(modal);
    }

    if (interaction.isModalSubmit()) {
        const [, islem, roleId] = interaction.customId.split('_');
        const targetId = interaction.fields.getTextInputValue('uid');
        let ekip = db[roleId];

        try {
            const target = await interaction.guild.members.fetch(targetId);
            
            if (islem === 'ekle') {
                await target.roles.add(roleId);
                if(!ekip.uyeler.includes(targetId)) ekip.uyeler.push(targetId);
                await logGonder(interaction, '📥 Ekibe Üye Eklendi', '#2ecc71', [
                    { name: '📋 Ekip', value: `\`${ekip.adi}\``, inline: true },
                    { name: '👤 Kullanıcı', value: `${target} (\`${target.id}\`)`, inline: true },
                    { name: '📊 Yeni Üye Sayısı', value: `\`${ekip.uyeler.length}\``, inline: false }
                ]);
            } else {
                await target.roles.remove(roleId);
                ekip.uyeler = ekip.uyeler.filter(i => i !== targetId);
                await logGonder(interaction, '📤 Ekipten Üye Çıkarıldı', '#e67e22', [
                    { name: '📋 Ekip', value: `\`${ekip.adi}\``, inline: true },
                    { name: '👤 Kullanıcı', value: `${target} (\`${target.id}\`)`, inline: true },
                    { name: '📊 Yeni Üye Sayısı', value: `\`${ekip.uyeler.length}\``, inline: false }
                ]);
            }

            dbYaz(db);
            await interaction.reply({ content: `✅ İşlem tamamlandı: **${target.user.tag}**`, flags: [MessageFlags.Ephemeral] });
        } catch (e) { await interaction.reply({ content: '❌ Geçersiz ID veya kullanıcı bulunamadı.', flags: [MessageFlags.Ephemeral] }); }
    }
});

client.login(config.TOKEN);